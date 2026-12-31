import type { Tx } from "../lib/db.js";

/** O que o comando de características não pode mudar, medido antes e depois dentro da mesma transação. */
export interface Medicao {
  totais: { produtos: number; ativos: number; estoque: number; movimentos: number; vendas: number; faturamento: string; custo: string };
  auditoria: number;
  /** Por produto: estoque, o que nunca muda (preço, custo, mínimo, unidade, ativo...) e a linha inteira. */
  porProduto: Map<string, { nome: string; saldo: number; fixo: string; inteiro: string }>;
}

/** Colunas que o plano pode mudar. Coluna nova na tabela entra sozinha na conferência. */
const MUDAM = ["nome", "categoria", "categoria_id", "codigo", "atributos", "atributos_na", "atualizado_em"];

export async function medir(tx: Tx): Promise<Medicao> {
  const linhas = await tx<{ id: string; nome: string; ativo: boolean; saldo: number; fixo: string; inteiro: string }[]>`
    SELECT p.id, p.nome, p.ativo, s.saldo, (to_jsonb(p) - ${MUDAM}::text[])::text AS fixo, to_jsonb(p)::text AS inteiro
    FROM produto p JOIN saldo_estoque s ON s.produto_id = p.id
  `;
  const [t] = await tx<{ movimentos: number; vendas: number; auditoria: number; faturamento: string; custo: string }[]>`
    SELECT (SELECT count(*)::int FROM movimento_estoque) AS movimentos,
           (SELECT count(*)::int FROM venda) AS vendas,
           (SELECT count(*)::int FROM auditoria) AS auditoria,
           (SELECT COALESCE(sum(quantidade * preco_cobrado), 0)::numeric(14,2)::text FROM venda_linha) AS faturamento,
           (SELECT COALESCE(sum(quantidade * custo), 0)::numeric(14,2)::text FROM venda_linha) AS custo
  `;
  if (!t) throw new Error("a medição não retornou linha");
  const { auditoria, ...somas } = t;
  return {
    totais: { produtos: linhas.length, ativos: linhas.filter((l) => l.ativo).length, estoque: linhas.reduce((s, l) => s + l.saldo, 0), ...somas },
    auditoria,
    porProduto: new Map(linhas.map((l) => [l.id, l])),
  };
}

/** Diferenças proibidas; vazio = a prova passou. Produto fora do plano tem de estar igual em tudo. */
export function compararMedicoes(antes: Medicao, depois: Medicao, doPlano: ReadonlySet<string>): string[] {
  const diferencas = (Object.keys(antes.totais) as Array<keyof Medicao["totais"]>)
    .filter((k) => antes.totais[k] !== depois.totais[k])
    .map((k) => `${k}: era ${antes.totais[k]}, ficou ${depois.totais[k]}`);
  for (const [id, a] of antes.porProduto) {
    const d = depois.porProduto.get(id);
    if (!d) diferencas.push(`"${a.nome}": o produto sumiu`);
    else if (a.saldo !== d.saldo) diferencas.push(`"${a.nome}": o estoque era ${a.saldo} e ficou ${d.saldo}`);
    else if (a.fixo !== d.fixo) diferencas.push(`"${a.nome}": mudou algo além de nome, categoria, código e características`);
    else if (!doPlano.has(id) && a.inteiro !== d.inteiro) diferencas.push(`"${a.nome}": não está no plano e mudou`);
  }
  return diferencas;
}
