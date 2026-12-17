import type { Movimento, MovimentoLote } from "@borracharia/shared";
import { sql } from "../lib/db.js";
import { ErroNaoEncontrado, ErroRegraNegocio } from "../lib/erros.js";

/**
 * Registra um lote de movimentos de forma atômica. Trava os produtos (ordem fixa de id, sem
 * deadlock), confere que nenhum saldo ficaria negativo e insere no livro-razão.
 */
export async function registrarLote(lote: MovimentoLote, usuarioId: string, origem = "sistema"): Promise<{ registrados: number }> {
  const deltaPorProduto = new Map<string, number>();
  for (const i of lote.itens) deltaPorProduto.set(i.produtoId, (deltaPorProduto.get(i.produtoId) ?? 0) + i.quantidade);
  const ids = [...deltaPorProduto.keys()].sort();

  return sql.begin(async (tx) => {
    const travados = await tx<{ id: string; nome: string; ativo: boolean }[]>`
      SELECT id, nome, ativo FROM produto WHERE id IN ${tx(ids)} ORDER BY id FOR UPDATE
    `;
    if (travados.length !== ids.length) throw new ErroNaoEncontrado("Produto");

    const saldos = await tx<{ produtoId: string; saldo: number }[]>`
      SELECT produto_id, saldo FROM saldo_estoque WHERE produto_id IN ${tx(ids)}
    `;
    const saldoPorProduto = new Map(saldos.map((s) => [s.produtoId, s.saldo]));

    for (const p of travados) {
      if (!p.ativo) throw new ErroRegraNegocio(`"${p.nome}" está inativo`);
      const saldo = saldoPorProduto.get(p.id) ?? 0;
      const delta = deltaPorProduto.get(p.id) ?? 0;
      if (saldo + delta < 0) {
        throw new ErroRegraNegocio(`Estoque insuficiente para "${p.nome}": saldo ${saldo}, saída ${Math.abs(delta)}`);
      }
    }

    for (const i of lote.itens) {
      await tx`
        INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo, usuario_id, origem)
        VALUES (${i.produtoId}, ${i.tipo}, ${i.quantidade}, ${i.precoUnitario}, ${lote.motivo}, ${usuarioId}, ${origem})
      `;
    }
    return { registrados: lote.itens.length };
  }) as Promise<{ registrados: number }>;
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
