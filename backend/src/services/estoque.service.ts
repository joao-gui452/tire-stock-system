import { TIPOS_MOVIMENTO_MANUAL, type Movimento, type MovimentoLote, type TipoMovimento } from "@borracharia/shared";
import { sql, type Tx } from "../lib/db.js";
import { ErroNaoEncontrado, ErroRegraNegocio } from "../lib/erros.js";

/** Linha do livro-razão: aceita todos os tipos, porque venda, compra e nota fiscal também gravam por aqui. */
interface ItemLivroRazao {
  produtoId: string;
  tipo: TipoMovimento;
  quantidade: number;
  precoUnitario: number | null;
}

interface OpcoesMovimento {
  motivo: string;
  usuarioId: string;
  origem: string;
  /** Cancelamento de venda precisa devolver estoque mesmo de produto desativado depois. */
  permitirInativo?: boolean;
}

/**
 * Registra movimentos DENTRO de uma transação já aberta (quem chama controla o commit).
 * Trava os produtos (ordem fixa de id, sem deadlock), confere que nenhum saldo ficaria
 * negativo e insere no livro-razão. É a única porta de escrita do estoque.
 */
export async function registrarMovimentos(tx: Tx, itens: ItemLivroRazao[], o: OpcoesMovimento): Promise<void> {
  const deltaPorProduto = new Map<string, number>();
  for (const i of itens) deltaPorProduto.set(i.produtoId, (deltaPorProduto.get(i.produtoId) ?? 0) + i.quantidade);
  const ids = [...deltaPorProduto.keys()].sort();

  const travados = await tx<{ id: string; nome: string; ativo: boolean }[]>`
    SELECT id, nome, ativo FROM produto WHERE id IN ${tx(ids)} ORDER BY id FOR UPDATE
  `;
  if (travados.length !== ids.length) throw new ErroNaoEncontrado("Produto");

  const saldos = await tx<{ produtoId: string; saldo: number }[]>`
    SELECT produto_id, saldo FROM saldo_estoque WHERE produto_id IN ${tx(ids)}
  `;
  const saldoPorProduto = new Map(saldos.map((s) => [s.produtoId, s.saldo]));

  for (const p of travados) {
    if (!p.ativo && !o.permitirInativo) throw new ErroRegraNegocio(`"${p.nome}" está inativo`);
    const saldo = saldoPorProduto.get(p.id) ?? 0;
    const delta = deltaPorProduto.get(p.id) ?? 0;
    if (saldo + delta < 0) {
      throw new ErroRegraNegocio(`Estoque insuficiente para "${p.nome}": tem ${saldo}, saída ${Math.abs(delta)}`);
    }
  }

  for (const i of itens) {
    await tx`
      INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo, usuario_id, origem)
      VALUES (${i.produtoId}, ${i.tipo}, ${i.quantidade}, ${i.precoUnitario}, ${o.motivo}, ${o.usuarioId}, ${o.origem})
    `;
  }
}

const tiposManuais: ReadonlySet<TipoMovimento> = new Set(TIPOS_MOVIMENTO_MANUAL);

/**
 * Lote avulso (entrada manual, ajuste, perda): uma transação, um motivo comum. Confere o tipo de novo além do
 * schema da rota, porque o assistente chama direto: venda por aqui escaparia da regra de motivo do preço.
 */
export async function registrarLote(
  lote: MovimentoLote,
  usuarioId: string,
  origem = "sistema",
): Promise<{ registrados: number }> {
  for (const i of lote.itens) {
    if (!tiposManuais.has(i.tipo)) throw new ErroRegraNegocio("Tipo de movimento não aceito no lançamento manual");
    if (i.tipo !== "COMPRA" && i.precoUnitario !== null) throw new ErroRegraNegocio("Só a entrada por compra aceita custo");
  }
  await sql.begin((tx) => registrarMovimentos(tx, lote.itens, { motivo: lote.motivo, usuarioId, origem }));
  return { registrados: lote.itens.length };
}

export async function listarMovimentos(produtoId: string, limite = 100): Promise<Movimento[]> {
  const linhas = await sql<(Omit<Movimento, "id" | "criadoEm"> & { id: string; criadoEm: Date })[]>`
    SELECT m.id::text AS id, m.produto_id, m.tipo, m.quantidade, m.preco_unitario, m.motivo,
           u.nome AS usuario_nome, m.origem, m.criado_em
    FROM movimento_estoque m LEFT JOIN usuario u ON u.id = m.usuario_id
    WHERE m.produto_id = ${produtoId}
    ORDER BY m.criado_em DESC, m.id DESC
    LIMIT ${limite}
  `;
  return linhas.map((l) => ({ ...l, criadoEm: l.criadoEm.toISOString() }));
}
