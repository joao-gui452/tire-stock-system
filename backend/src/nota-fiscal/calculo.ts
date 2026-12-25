/** Contas de dinheiro da nota, sempre em centavos inteiros. */

export const paraCentavos = (reais: number): number => Math.round(reais * 100);
export const paraReais = (centavos: number): number => centavos / 100;

/**
 * Divide `total` proporcionalmente aos `pesos`. As sobras do arredondamento vão, um centavo cada, para as
 * maiores frações (empate: a primeira linha), então a soma das partes é SEMPRE igual ao total.
 * Se todos os pesos são zero, divide em partes iguais.
 */
export function ratear(total: number, pesos: readonly number[]): number[] {
  if (pesos.length === 0) return [];
  const soma = pesos.reduce((s, p) => s + BigInt(p), 0n);
  const base = soma === 0n ? pesos.map(() => 1n) : pesos.map((p) => BigInt(p));
  const divisor = soma === 0n ? BigInt(pesos.length) : soma;
  const partes = base.map((p, i) => ({ i, inteiro: (BigInt(total) * p) / divisor, resto: (BigInt(total) * p) % divisor }));
  let sobra = BigInt(total) - partes.reduce((s, p) => s + p.inteiro, 0n);
  const saida = partes.map((p) => Number(p.inteiro));
  for (const p of [...partes].sort((a, b) => (a.resto === b.resto ? a.i - b.i : a.resto > b.resto ? -1 : 1))) {
    if (sobra === 0n) break;
    saida[p.i] = (saida[p.i] ?? 0) + 1;
    sobra--;
  }
  return saida;
}

/**
 * Completa uma parcela (frete, desconto…): respeita o que já veio em cada item e rateia só a diferença
 * para o total da nota. Devolve null se os itens somam MAIS que o total (nota inconsistente).
 */
export function completarParcela(total: number, porItem: readonly number[], pesos: readonly number[]): number[] | null {
  const falta = total - porItem.reduce((s, v) => s + v, 0);
  if (falta < 0) return null;
  const extra = ratear(falta, pesos);
  return porItem.map((v, i) => v + (extra[i] ?? 0));
}

export interface ParcelasItem {
  valorProduto: number;
  valorDesconto: number;
  valorFrete: number;
  valorSeguro: number;
  valorOutras: number;
  valorIpi: number;
  valorSt: number;
}
export interface OpcoesCusto {
  incluirFrete: boolean;
  incluirIpi: boolean;
  incluirSt: boolean;
}

/** Custo total do item em centavos. O interruptor de frete vale também para seguro e outras despesas. */
export function custoDoItem(i: ParcelasItem, o: OpcoesCusto): number {
  const total =
    i.valorProduto - i.valorDesconto +
    (o.incluirFrete ? i.valorFrete + i.valorSeguro + i.valorOutras : 0) +
    (o.incluirIpi ? i.valorIpi : 0) +
    (o.incluirSt ? i.valorSt : 0);
  return Math.max(0, total);
}

/** Custo por unidade em centavos (meio centavo sobe). Zero vira null: custo zero não entra no cadastro. */
export function custoPorUnidade(custoTotal: number, quantidade: number): number | null {
  const c = Math.floor((2 * custoTotal + quantidade) / (2 * quantidade));
  return c === 0 ? null : c;
}

/** Fração de variação sobre o custo de hoje; null sem custo anterior para comparar. */
export const variacao = (antes: number | null, depois: number | null): number | null =>
  antes === null || antes === 0 || depois === null ? null : (depois - antes) / antes;
