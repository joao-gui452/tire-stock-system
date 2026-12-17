import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { MensagemInput, PayloadProposta, Proposta } from "@borracharia/shared";
import type { ClienteIA } from "./cliente-ia.js";
import type { Consumo } from "./consumo.js";
import type { Conversas, MensagemTexto } from "./conversas.js";
import { criarRegistro, FERRAMENTAS } from "./ferramentas.js";
import { conversar, type DepsAssistente } from "./orquestrador.js";
import type { Ferramenta, UsuarioIA } from "./tipos.js";

const dono: UsuarioIA = { id: "11111111-1111-4111-8111-111111111111", nome: "Dono Teste", papel: "DONO" };
const funcionario: UsuarioIA = { id: "22222222-2222-4222-8222-222222222222", nome: "Func Teste", papel: "FUNCIONARIO" };
const PRODUTO_ID = "33333333-3333-4333-8333-333333333333";

const uso = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50, cache_creation_input_tokens: 10 };

function resposta(parcial: Partial<Anthropic.Message>): Anthropic.Message {
  return {
    id: "msg_teste",
    type: "message",
    role: "assistant",
    model: "teste",
    content: [],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: uso,
    ...parcial,
  } as unknown as Anthropic.Message;
}

const texto = (t: string): Anthropic.TextBlock => ({ type: "text", text: t, citations: null }) as Anthropic.TextBlock;
const chamada = (id: string, name: string, input: unknown): Anthropic.ToolUseBlock => ({ type: "tool_use", id, name, input }) as Anthropic.ToolUseBlock;

function iaRoteirizada(respostas: Anthropic.Message[]) {
  const criarMensagem = vi.fn<ClienteIA["criarMensagem"]>();
  for (const r of respostas) criarMensagem.mockResolvedValueOnce(r);
  return { criarMensagem } satisfies ClienteIA;
}

function montar({ ferramentas, gasto, ...over }: Omit<Partial<DepsAssistente>, "ferramentas"> & { ferramentas?: Ferramenta[]; gasto?: number } = {}) {
  const registrado: { modelo: string; uso: unknown }[] = [];
  const gravadas: MensagemTexto[] = [];
  const propostas: PayloadProposta[] = [];
  const consumo: Consumo = {
    gastoHojeUsd: async () => gasto ?? 0,
    registrar: async (modelo, u) => {
      registrado.push({ modelo, uso: u });
      return 0;
    },
  };
  const conversas: Conversas = {
    abrir: async (id) => id ?? "44444444-4444-4444-8444-444444444444",
    historico: async () => [],
    anexar: async (_id, ms) => void gravadas.push(...ms),
  };
  const deps: DepsAssistente = {
    ia: iaRoteirizada([resposta({ content: [texto("oi")] })]),
    ferramentas: criarRegistro(ferramentas ?? []),
    consumo,
    conversas,
    criarProposta: async (payload) => {
      propostas.push(payload);
      return { id: "55555555-5555-4555-8555-555555555555", tipo: payload.tipo, titulo: "t", resumo: "r", payload, status: "PENDENTE", criadaEm: new Date().toISOString() } satisfies Proposta;
    },
    modelos: { rapido: "haiku-teste", analise: "sonnet-teste" },
    limiteDiarioUsd: 2,
    fusoHorario: "America/Sao_Paulo",
    agora: () => new Date("2026-12-16T15:00:00Z"),
    ...over,
  };
  return { deps, registrado, gravadas, propostas };
}

const entrada = (t: string, extra: Partial<MensagemInput> = {}): MensagemInput => ({ conversaId: null, texto: t, imagemBase64: null, imagemTipo: null, ...extra });

const ferramentaFake = (nome: string, somenteDono: boolean, executar: Ferramenta["executar"]): Ferramenta => ({
  nome,
  somenteDono,
  definicao: { name: nome, description: nome, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  executar,
});

describe("conversar — resposta direta", () => {
  it("devolve o texto, grava só o texto da troca e registra o consumo", async () => {
    const { deps, registrado, gravadas } = montar();
    const r = await conversar(deps, dono, entrada("quanto vendi hoje?"));
    expect(r.resposta).toBe("oi");
    expect(r.propostas).toEqual([]);
    expect(gravadas).toEqual([
      { papel: "user", texto: "quanto vendi hoje?" },
      { papel: "assistant", texto: "oi" },
    ]);
    expect(registrado).toEqual([{ modelo: "haiku-teste", uso: { entrada: 100, saida: 20, cacheLeitura: 50, cacheEscrita: 10 } }]);
  });

  it("monta a requisição com cache, esforço, system estático e contexto na mensagem", async () => {
    const { deps } = montar();
    await conversar(deps, dono, entrada("oi"));
    const params = vi.mocked(deps.ia.criarMensagem).mock.calls[0]![0];
    expect(params.cache_control).toEqual({ type: "ephemeral" });
    expect(params.output_config).toEqual({ effort: "low" });
    expect(params.model).toBe("haiku-teste");
    expect(params).not.toHaveProperty("temperature");
    expect(params).not.toHaveProperty("tool_choice"); // forçar ferramenta dá 400 nesses modelos
    expect(typeof params.system).toBe("string");
    expect(params.system).not.toMatch(/Dono Teste|2026/); // nada variável no prefixo em cache
    const ultima = params.messages.at(-1)!;
    const conteudo = JSON.stringify(ultima.content);
    expect(conteudo).toContain("Dono Teste");
    expect(conteudo).toContain("dono");
    expect(conteudo).toContain("16/12/2026");
  });

  it("pergunta analítica usa o modelo de análise com esforço médio", async () => {
    const { deps, registrado } = montar();
    await conversar(deps, dono, entrada("analise a margem do mês"));
    expect(vi.mocked(deps.ia.criarMensagem).mock.calls[0]![0].model).toBe("sonnet-teste");
    expect(vi.mocked(deps.ia.criarMensagem).mock.calls[0]![0].output_config).toEqual({ effort: "medium" });
    expect(registrado[0]?.modelo).toBe("sonnet-teste");
  });

  it("recusa do modelo vira mensagem amigável", async () => {
    const { deps } = montar({ ia: iaRoteirizada([resposta({ stop_reason: "refusal", content: [] })]) });
    const r = await conversar(deps, dono, entrada("x"));
    expect(r.resposta).toMatch(/Não posso ajudar/);
  });

  it("resposta cortada por tamanho avisa o usuário", async () => {
    const { deps } = montar({ ia: iaRoteirizada([resposta({ stop_reason: "max_tokens", content: [texto("parcial")] })]) });
    const r = await conversar(deps, dono, entrada("x"));
    expect(r.resposta).toContain("parcial");
    expect(r.resposta).toMatch(/cortada/);
  });
});

describe("conversar — loop de ferramentas", () => {
  it("executa a ferramenta, devolve tool_result na mesma mensagem e continua até o fim", async () => {
    const executar = vi.fn(async () => ({ saldo: 7 }));
    const ia = iaRoteirizada([
      resposta({ stop_reason: "tool_use", content: [texto("vou ver"), chamada("tu_1", "consultar", { q: 1 }), chamada("tu_2", "consultar", { q: 2 })] }),
      resposta({ content: [texto("Tem 7.")] }),
    ]);
    const { deps, registrado } = montar({ ia, ferramentas: [ferramentaFake("consultar", false, executar)] });

    const r = await conversar(deps, dono, entrada("quanto tem?"));

    expect(r.resposta).toBe("Tem 7.");
    expect(executar).toHaveBeenCalledTimes(2);
    expect(registrado).toHaveLength(2); // consumo registrado a cada chamada ao modelo
    const segunda = vi.mocked(ia.criarMensagem).mock.calls[1]![0].messages;
    const assistente = segunda.at(-2)!;
    const resultados = segunda.at(-1)!;
    expect(assistente.role).toBe("assistant");
    expect(resultados.role).toBe("user");
    expect(resultados.content).toEqual([
      { type: "tool_result", tool_use_id: "tu_1", content: JSON.stringify({ saldo: 7 }) },
      { type: "tool_result", tool_use_id: "tu_2", content: JSON.stringify({ saldo: 7 }) },
    ]);
  });

  it("erro da ferramenta volta ao modelo como is_error, sem derrubar a conversa", async () => {
    const ia = iaRoteirizada([
      resposta({ stop_reason: "tool_use", content: [chamada("tu_1", "quebra", {})] }),
      resposta({ content: [texto("não consegui")] }),
    ]);
    const quebra = ferramentaFake("quebra", false, async () => {
      throw new Error("segredo interno do banco");
    });
    const { deps } = montar({ ia, ferramentas: [quebra] });
    const r = await conversar(deps, dono, entrada("x"));
    expect(r.resposta).toBe("não consegui");
    const resultados = vi.mocked(ia.criarMensagem).mock.calls[1]![0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(resultados[0]).toMatchObject({ is_error: true, content: "Erro interno ao executar a ferramenta." });
    expect(JSON.stringify(resultados)).not.toContain("segredo interno");
  });

  it("limita as rodadas de ferramenta", async () => {
    const sempreChama = Array.from({ length: 20 }, (_, i) => resposta({ stop_reason: "tool_use", content: [chamada(`tu_${i}`, "consultar", {})] }));
    const ia = iaRoteirizada(sempreChama);
    const { deps } = montar({ ia, ferramentas: [ferramentaFake("consultar", false, async () => ({}))] });
    const r = await conversar(deps, dono, entrada("x"));
    expect(vi.mocked(ia.criarMensagem).mock.calls.length).toBeLessThanOrEqual(8);
    expect(r.resposta).toMatch(/Não consegui concluir/);
  });
});

describe("conversar — propostas: a IA só propõe, nunca grava", () => {
  it("propor_ajuste_estoque cria proposta pendente via criarProposta e a devolve", async () => {
    const ia = iaRoteirizada([
      resposta({ stop_reason: "tool_use", content: [chamada("tu_1", "propor_ajuste_estoque", { produtoId: PRODUTO_ID, quantidade: -2, motivo: "Quebrou 2 no depósito" })] }),
      resposta({ content: [texto("Proposta pronta para confirmar.")] }),
    ]);
    const { deps, propostas } = montar({ ia });
    deps.ferramentas = criarRegistro(FERRAMENTAS); // registro real: usa as definições de verdade
    const r = await conversar(deps, funcionario, entrada("quebraram 2 pneus"));
    expect(propostas).toEqual([{ tipo: "AJUSTAR_ESTOQUE", produtoId: PRODUTO_ID, quantidade: -2, motivo: "Quebrou 2 no depósito" }]);
    expect(r.propostas).toHaveLength(1);
    expect(r.propostas[0]?.status).toBe("PENDENTE");
  });

  it("proposta sem motivo é rejeitada pela validação (volta como erro ao modelo)", async () => {
    const ia = iaRoteirizada([
      resposta({ stop_reason: "tool_use", content: [chamada("tu_1", "propor_ajuste_estoque", { produtoId: PRODUTO_ID, quantidade: -2, motivo: "" })] }),
      resposta({ content: [texto("preciso do motivo")] }),
    ]);
    const { deps, propostas } = montar({ ia });
    deps.ferramentas = criarRegistro(FERRAMENTAS);
    const r = await conversar(deps, dono, entrada("x"));
    expect(propostas).toEqual([]);
    expect(r.propostas).toEqual([]);
    const resultados = vi.mocked(ia.criarMensagem).mock.calls[1]![0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(resultados[0]).toMatchObject({ is_error: true });
  });
});

describe("permissões por papel", () => {
  const registro = criarRegistro(FERRAMENTAS);
  const nomes = (papel: UsuarioIA["papel"]) => registro.definicoesPara(papel).map((t) => t.name);

  it("funcionário não recebe ferramentas de custo, lucro, análise nem de preço", () => {
    const f = nomes("FUNCIONARIO");
    for (const proibida of ["analise_resumo", "analise_margem", "o_que_comprar", "propor_alterar_preco"]) expect(f).not.toContain(proibida);
    expect(f).toEqual(expect.arrayContaining(["buscar_produtos", "propor_compra", "propor_ajuste_estoque", "interpretar_lista_compra"]));
  });

  it("dono recebe todas", () => {
    expect(nomes("DONO")).toEqual(expect.arrayContaining(["analise_resumo", "analise_margem", "o_que_comprar", "propor_alterar_preco"]));
  });

  it("se o modelo 'inventar' uma ferramenta de dono para funcionário, é bloqueado na execução", async () => {
    const r = await registro.executar("analise_margem", {}, { usuario: funcionario, conversaId: "c", criarProposta: async () => { throw new Error("não deve chamar"); } });
    expect(r.erro).toBe(true);
    expect(r.conteudo).toMatch(/só para o dono/);
  });

  it("a lista de ferramentas é estável (mesma ordem) para o cache de prefixo", () => {
    expect(nomes("DONO")).toEqual(nomes("DONO"));
  });
});

describe("limite diário e imagem", () => {
  it("bloqueia com mensagem clara ao estourar o limite e NÃO chama a IA", async () => {
    const { deps } = montar({ gasto: 2.01 });
    await expect(conversar(deps, dono, entrada("oi"))).rejects.toMatchObject({ codigo: "LIMITE_DIARIO", statusHttp: 429 });
    expect(deps.ia.criarMensagem).not.toHaveBeenCalled();
  });

  it("imagem vai na requisição, usa o modelo de análise e NÃO é gravada no histórico", async () => {
    const { deps, gravadas } = montar();
    await conversar(deps, dono, entrada("lança essa nota", { imagemBase64: "AAAA", imagemTipo: "image/jpeg" }));
    const params = vi.mocked(deps.ia.criarMensagem).mock.calls[0]![0];
    expect(params.model).toBe("sonnet-teste");
    const blocos = params.messages.at(-1)!.content as Anthropic.ContentBlockParam[];
    expect(blocos[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } });
    expect(JSON.stringify(gravadas)).not.toContain("AAAA");
    expect(gravadas[0]?.texto).toBe("[foto anexada] lança essa nota");
  });

  it("imagem sem tipo é recusada", async () => {
    const { deps } = montar();
    await expect(conversar(deps, dono, entrada("x", { imagemBase64: "AAAA" }))).rejects.toThrow(/tipo/);
  });
});

describe("falhas da API de IA", () => {
  it("erro 429 vira 'assistente ocupado' sem vazar detalhes", async () => {
    const ia: ClienteIA = { criarMensagem: vi.fn().mockRejectedValue(Object.assign(new Error("rate limited: chave sk-ant-xyz"), { status: 429 })) };
    const { deps } = montar({ ia });
    const erro = await conversar(deps, dono, entrada("x")).catch((e: unknown) => e);
    expect(erro).toMatchObject({ codigo: "IA_OCUPADA", statusHttp: 503 });
    expect(JSON.stringify(erro)).not.toContain("sk-ant");
  });

  it("erro genérico vira 502 e não grava a troca", async () => {
    const ia: ClienteIA = { criarMensagem: vi.fn().mockRejectedValue(new Error("boom")) };
    const { deps, gravadas } = montar({ ia });
    await expect(conversar(deps, dono, entrada("x"))).rejects.toMatchObject({ codigo: "IA_INDISPONIVEL", statusHttp: 502 });
    expect(gravadas).toEqual([]);
  });
});
