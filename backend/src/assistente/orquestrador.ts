import type Anthropic from "@anthropic-ai/sdk";
import type { MensagemInput, MensagemResposta, PayloadProposta, Proposta } from "@borracharia/shared";
import { ErroAplicacao, ErroRegraNegocio } from "../lib/erros.js";
import { logger } from "../lib/logger.js";
import type { ClienteIA } from "./cliente-ia.js";
import { MAX_ITERACOES_FERRAMENTA, MAX_TOKENS_RESPOSTA } from "./config.js";
import type { Consumo } from "./consumo.js";
import type { Conversas } from "./conversas.js";
import { escolherModelo, type ModelosConfig } from "./modelo.js";
import { contextoDaMensagem, SYSTEM_PROMPT } from "./prompt.js";
import type { RegistroFerramentas, UsuarioIA } from "./tipos.js";

export interface DepsAssistente {
  ia: ClienteIA;
  ferramentas: RegistroFerramentas;
  consumo: Consumo;
  conversas: Conversas;
  /** Registra a proposta (PENDENTE) no banco. */
  criarProposta(payload: PayloadProposta, usuario: UsuarioIA, conversaId: string): Promise<Proposta>;
  modelos: ModelosConfig;
  limiteDiarioUsd: number;
  fusoHorario: string;
  agora(): Date;
}

const TEXTO_RECUSA = "Não posso ajudar com esse pedido.";
const TEXTO_SEM_CONCLUSAO = "Não consegui concluir esse pedido com segurança. Tente dividir em partes menores.";
const TEXTO_CORTADO = "\n\n(A resposta foi cortada por tamanho. Peça para eu continuar.)";
const MARCADOR_FOTO = "[foto anexada]";

const textoDe = (content: Anthropic.ContentBlock[]): string =>
  content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

/** Erros da API viram erros de negócio sem expor detalhes (nem a requisição, que pode ter imagem). */
function traduzirErroIA(err: unknown): never {
  if (err instanceof ErroAplicacao) throw err;
  const status = (err as { status?: number } | null)?.status;
  logger.error({ status, tipo: (err as Error | null)?.name }, "falha ao chamar a API da Anthropic");
  if (status === 429) throw new ErroAplicacao("IA_OCUPADA", "O assistente está ocupado agora. Tente de novo em instantes.", 503);
  if (status === 401 || status === 403) throw new ErroAplicacao("IA_NAO_AUTORIZADA", "A chave da IA foi recusada. Avise o responsável pelo sistema.", 502);
  throw new ErroAplicacao("IA_INDISPONIVEL", "Não consegui falar com o assistente agora. Tente de novo em instantes.", 502);
}

export function mensagemLimiteAtingido(gasto: number, limite: number): string {
  return `O assistente atingiu o limite de gasto de hoje (US$ ${gasto.toFixed(2)} de US$ ${limite.toFixed(2)}). Ele volta amanhã; o dono pode ajustar ASSISTENTE_LIMITE_DIARIO_USD.`;
}

export async function conversar(deps: DepsAssistente, usuario: UsuarioIA, entrada: MensagemInput): Promise<MensagemResposta> {
  const gasto = await deps.consumo.gastoHojeUsd();
  if (gasto >= deps.limiteDiarioUsd) throw new ErroAplicacao("LIMITE_DIARIO", mensagemLimiteAtingido(gasto, deps.limiteDiarioUsd), 429);

  const temImagem = entrada.imagemBase64 !== null && entrada.imagemTipo !== null;
  if ((entrada.imagemBase64 === null) !== (entrada.imagemTipo === null)) {
    throw new ErroRegraNegocio("Envie a imagem junto com o tipo (jpeg, png ou webp)");
  }

  const conversaId = await deps.conversas.abrir(entrada.conversaId, usuario.id);
  const historico = await deps.conversas.historico(conversaId);
  const escolha = escolherModelo(entrada.texto, temImagem, deps.modelos);

  const contexto = contextoDaMensagem(deps.agora(), deps.fusoHorario, usuario.nome, usuario.papel);
  const conteudoUsuario: Anthropic.ContentBlockParam[] = [];
  if (temImagem && entrada.imagemBase64 !== null && entrada.imagemTipo !== null) {
    conteudoUsuario.push({ type: "image", source: { type: "base64", media_type: entrada.imagemTipo, data: entrada.imagemBase64 } });
  }
  conteudoUsuario.push({ type: "text", text: `${contexto}\n${entrada.texto}` });

  const mensagens: Anthropic.MessageParam[] = [
    ...historico.map((m): Anthropic.MessageParam => ({ role: m.papel, content: m.texto })),
    { role: "user", content: conteudoUsuario },
  ];

  const propostas: Proposta[] = [];
  const ctx = {
    usuario,
    conversaId,
    criarProposta: async (payload: PayloadProposta): Promise<Proposta> => {
      const p = await deps.criarProposta(payload, usuario, conversaId);
      propostas.push(p);
      return p;
    },
  };
  // Lista fixa por papel e em ordem estável: faz parte do prefixo em cache.
  const tools = deps.ferramentas.definicoesPara(usuario.papel);

  let resposta = TEXTO_SEM_CONCLUSAO;
  for (let rodada = 0; rodada < MAX_ITERACOES_FERRAMENTA; rodada++) {
    let r: Anthropic.Message;
    try {
      r = await deps.ia.criarMensagem({
        model: escolha.modelo,
        max_tokens: MAX_TOKENS_RESPOSTA,
        cache_control: { type: "ephemeral" }, // cache automático do último bloco: o prefixo cresce a cada rodada
        output_config: { effort: escolha.esforco },
        system: SYSTEM_PROMPT,
        tools,
        messages: mensagens,
      });
    } catch (err) {
      traduzirErroIA(err);
    }

    await deps.consumo.registrar(escolha.modelo, {
      entrada: r.usage.input_tokens,
      saida: r.usage.output_tokens,
      cacheLeitura: r.usage.cache_read_input_tokens ?? 0,
      cacheEscrita: r.usage.cache_creation_input_tokens ?? 0,
    });

    if (r.stop_reason === "refusal") {
      resposta = TEXTO_RECUSA;
      break;
    }

    const chamadas = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (r.stop_reason !== "tool_use" || chamadas.length === 0) {
      const texto = textoDe(r.content);
      resposta = texto === "" ? TEXTO_SEM_CONCLUSAO : r.stop_reason === "max_tokens" ? `${texto}${TEXTO_CORTADO}` : texto;
      break;
    }

    // Devolve o conteúdo COMPLETO do assistente (inclui blocos de raciocínio) e TODOS os resultados numa só mensagem.
    mensagens.push({ role: "assistant", content: r.content });
    const resultados: Anthropic.ToolResultBlockParam[] = [];
    for (const c of chamadas) {
      const res = await deps.ferramentas.executar(c.name, c.input, ctx);
      resultados.push({ type: "tool_result", tool_use_id: c.id, content: res.conteudo, ...(res.erro ? { is_error: true } : {}) });
    }
    mensagens.push({ role: "user", content: resultados });
  }

  // Só o texto da troca é guardado: sem imagem, sem ferramentas, sem raciocínio.
  const textoUsuario = temImagem ? `${MARCADOR_FOTO} ${entrada.texto}` : entrada.texto;
  await deps.conversas.anexar(conversaId, [
    { papel: "user", texto: textoUsuario },
    { papel: "assistant", texto: resposta },
  ]);

  return { conversaId, resposta, propostas };
}
