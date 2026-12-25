import {
  MOTIVO_MAX_CHARS,
  compraConfirmarSchema,
  payloadPropostaSchema,
  propostaSchema,
  type Papel,
  type PayloadProposta,
  type Proposta,
  type TipoProposta,
} from "@borracharia/shared";
import { exigirSemCusto } from "../auth/visao.js";
import { sql } from "../lib/db.js";
import { ErroConflito, ErroNaoEncontrado, ErroProibido } from "../lib/erros.js";
import { logger } from "../lib/logger.js";
import { listarFornecedores } from "../services/fornecedor.service.js";
import { confirmarCompra } from "../services/compras.service.js";
import { registrarLote } from "../services/estoque.service.js";
import { atualizarProduto, obterProduto } from "../services/produto.service.js";
import { PROPOSTA_VALIDADE_HORAS } from "./config.js";
import type { UsuarioIA } from "./tipos.js";

const ORIGEM_ASSISTENTE = "assistente";
const SUFIXO_MOTIVO = " [via assistente]";

const brl = (n: number): string => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);

/** Anexa a origem ao motivo sem estourar o limite de caracteres. */
export const motivoComOrigem = (motivo: string): string => `${motivo.slice(0, MOTIVO_MAX_CHARS - SUFIXO_MOTIVO.length)}${SUFIXO_MOTIVO}`;

/** Quem pode CONFIRMAR cada tipo (a checagem final é sempre do serviço executor). */
export function papelPodeConfirmar(tipo: TipoProposta, papel: Papel): boolean {
  return tipo === "ALTERAR_PRECO" ? papel === "DONO" : true;
}

interface LinhaProposta {
  id: string;
  conversaId: string | null;
  usuarioId: string;
  tipo: TipoProposta;
  titulo: string;
  resumo: string;
  payload: unknown;
  status: Proposta["status"];
  erro: string | null;
  criadaEm: Date;
}

const COLUNAS = sql`id, conversa_id, usuario_id, tipo, titulo, resumo, payload, status, erro, criada_em`;

function paraProposta(l: LinhaProposta): Proposta {
  return propostaSchema.parse({
    id: l.id,
    tipo: l.tipo,
    titulo: l.titulo,
    resumo: l.resumo,
    payload: l.payload,
    status: l.status,
    criadaEm: l.criadaEm.toISOString(),
  });
}

/** Texto legível do que vai acontecer — é isto que o usuário lê antes de confirmar. */
export async function descreverProposta(payload: PayloadProposta): Promise<{ titulo: string; resumo: string }> {
  switch (payload.tipo) {
    case "LANCAR_COMPRA": {
      const produtos = await Promise.all(payload.itens.map((i) => obterProduto(i.produtoId)));
      const fornecedores = payload.fornecedorId ? await listarFornecedores() : [];
      const fornecedor = fornecedores.find((f) => f.id === payload.fornecedorId)?.nome;
      const linhas = payload.itens.map((i, idx) => {
        const custo = i.custoUnitario !== null ? ` a ${brl(i.custoUnitario)}` : "";
        return `${i.quantidade}× ${produtos[idx]?.nome ?? "?"}${custo}`;
      });
      const total = payload.itens.reduce((s, i) => s + i.quantidade, 0);
      return {
        titulo: `Lançar compra de ${total} unidade${total === 1 ? "" : "s"}`,
        resumo: `${linhas.join("; ")}${fornecedor ? ` — fornecedor ${fornecedor}` : ""}. Motivo: ${payload.motivo}`,
      };
    }
    case "AJUSTAR_ESTOQUE": {
      const p = await obterProduto(payload.produtoId);
      const sinal = payload.quantidade > 0 ? "+" : "";
      return {
        titulo: `Ajustar estoque de ${p.nome}`,
        resumo: `Estoque ${p.saldo} → ${p.saldo + payload.quantidade} (${sinal}${payload.quantidade}). Motivo: ${payload.motivo}`,
      };
    }
    case "ALTERAR_PRECO": {
      const p = await obterProduto(payload.produtoId);
      const antes = p.precoTabela === null ? "sem preço" : brl(p.precoTabela);
      return { titulo: `Alterar preço de ${p.nome}`, resumo: `${antes} → ${brl(payload.precoTabela)}. Motivo: ${payload.motivo}` };
    }
  }
}

export async function criarProposta(payloadBruto: PayloadProposta, usuario: UsuarioIA, conversaId: string | null): Promise<Proposta> {
  const payload = payloadPropostaSchema.parse(payloadBruto);
  if (!papelPodeConfirmar(payload.tipo, usuario.papel)) throw new ErroProibido("Apenas o dono pode propor esta alteração");
  if (payload.tipo === "LANCAR_COMPRA") exigirSemCusto(usuario, payload.itens);
  const { titulo, resumo } = await descreverProposta(payload);
  const [l] = await sql<LinhaProposta[]>`
    INSERT INTO proposta_ia (conversa_id, usuario_id, tipo, titulo, resumo, payload)
    VALUES (${conversaId}, ${usuario.id}, ${payload.tipo}, ${titulo}, ${resumo}, ${sql.json(payload)})
    RETURNING ${COLUNAS}
  `;
  if (!l) throw new Error("INSERT de proposta_ia não retornou linha");
  return paraProposta(l);
}

export async function listarPropostas(usuario: UsuarioIA, status?: Proposta["status"], conversaId?: string): Promise<Proposta[]> {
  const linhas = await sql<LinhaProposta[]>`
    SELECT ${COLUNAS} FROM proposta_ia
    WHERE (${usuario.papel === "DONO"} OR usuario_id = ${usuario.id})
      AND (${status ?? null}::text IS NULL OR status = ${status ?? null})
      AND (${conversaId ?? null}::uuid IS NULL OR conversa_id = ${conversaId ?? null})
    ORDER BY criada_em DESC LIMIT 100
  `;
  return linhas.map(paraProposta);
}

async function lerLinha(id: string): Promise<LinhaProposta> {
  const [l] = await sql<LinhaProposta[]>`SELECT ${COLUNAS} FROM proposta_ia WHERE id = ${id}`;
  if (!l) throw new ErroNaoEncontrado("Proposta");
  return l;
}

const podeResolver = (l: LinhaProposta, u: UsuarioIA): boolean => l.usuarioId === u.id || u.papel === "DONO";

/** Executa o payload pelos MESMOS serviços das rotas, com as permissões do usuário que confirmou. */
async function executar(payload: PayloadProposta, usuario: UsuarioIA): Promise<void> {
  const motivo = motivoComOrigem(payload.motivo);
  switch (payload.tipo) {
    case "LANCAR_COMPRA":
      exigirSemCusto(usuario, payload.itens);
      await confirmarCompra(
        compraConfirmarSchema.parse({ motivo, fornecedorId: payload.fornecedorId, textoOriginal: null, itens: payload.itens }),
        { id: usuario.id, papel: usuario.papel },
      );
      return;
    case "AJUSTAR_ESTOQUE":
      await registrarLote(
        { motivo, itens: [{ produtoId: payload.produtoId, tipo: "AJUSTE", quantidade: payload.quantidade, precoUnitario: null }] },
        usuario.id,
        ORIGEM_ASSISTENTE,
      );
      return;
    case "ALTERAR_PRECO":
      if (usuario.papel !== "DONO") throw new ErroProibido("Apenas o dono pode alterar preços");
      await atualizarProduto(payload.produtoId, { precoTabela: payload.precoTabela, motivo }, usuario.id);
      return;
  }
}

/**
 * Confirma uma proposta. Idempotente: só a transição PENDENTE → CONFIRMADA executa; repetir devolve
 * a proposta já confirmada sem reexecutar. A reivindicação é um UPDATE atômico (duas confirmações
 * simultâneas: só uma ganha). Se a execução falhar, a proposta volta a PENDENTE com o erro anotado.
 */
export async function confirmarProposta(id: string, usuario: UsuarioIA): Promise<Proposta> {
  const atual = await lerLinha(id);
  if (!podeResolver(atual, usuario)) throw new ErroProibido("Esta proposta é de outro usuário");
  if (!papelPodeConfirmar(atual.tipo, usuario.papel)) throw new ErroProibido("Apenas o dono pode confirmar esta proposta");
  if (atual.status === "CONFIRMADA") return paraProposta(atual);
  if (atual.status !== "PENDENTE") throw new ErroConflito(`Proposta já está ${atual.status === "RECUSADA" ? "recusada" : "expirada"}`);

  const idadeMs = Date.now() - atual.criadaEm.getTime();
  if (idadeMs > PROPOSTA_VALIDADE_HORAS * 3_600_000) {
    await sql`UPDATE proposta_ia SET status = 'EXPIRADA', resolvida_em = now() WHERE id = ${id} AND status = 'PENDENTE'`;
    throw new ErroConflito(`Proposta expirada (mais de ${PROPOSTA_VALIDADE_HORAS}h). Peça ao assistente para refazer`);
  }

  const payload = payloadPropostaSchema.parse(atual.payload); // revalida antes de reivindicar

  const [reivindicada] = await sql<LinhaProposta[]>`
    UPDATE proposta_ia SET status = 'CONFIRMADA', resolvida_em = now(), resolvida_por = ${usuario.id}, erro = NULL
    WHERE id = ${id} AND status = 'PENDENTE' RETURNING ${COLUNAS}
  `;
  if (!reivindicada) return paraProposta(await lerLinha(id)); // outra confirmação ganhou a corrida

  try {
    await executar(payload, usuario);
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 500) : "falha ao executar";
    await sql`
      UPDATE proposta_ia SET status = 'PENDENTE', resolvida_em = NULL, resolvida_por = NULL, erro = ${msg}
      WHERE id = ${id} AND status = 'CONFIRMADA'
    `;
    logger.warn({ propostaId: id, tipo: payload.tipo, erro: msg }, "falha ao executar proposta; voltou a PENDENTE");
    throw err;
  }
  return paraProposta(reivindicada);
}

export async function recusarProposta(id: string, usuario: UsuarioIA): Promise<Proposta> {
  const atual = await lerLinha(id);
  if (!podeResolver(atual, usuario)) throw new ErroProibido("Esta proposta é de outro usuário");
  if (atual.status === "RECUSADA") return paraProposta(atual);
  if (atual.status !== "PENDENTE") throw new ErroConflito("Só propostas pendentes podem ser recusadas");
  const [l] = await sql<LinhaProposta[]>`
    UPDATE proposta_ia SET status = 'RECUSADA', resolvida_em = now(), resolvida_por = ${usuario.id}
    WHERE id = ${id} AND status = 'PENDENTE' RETURNING ${COLUNAS}
  `;
  return l ? paraProposta(l) : paraProposta(await lerLinha(id));
}
