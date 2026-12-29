/** Cálculos puros da tela de venda (sem React), para ficarem testáveis. */

/** Item do carrinho como está no formulário: campo numérico vazio chega como NaN. */
export interface ItemCalculo {
  quantidade: number;
  precoUnitario: number;
  custo: number | null;
}

const numeroOuZero = (v: number): number => (Number.isFinite(v) ? v : 0);
const arredondar = (v: number): number => Math.round(v * 100) / 100;

/** Variação do preço cobrado sobre a tabela: negativa = desconto, positiva = acréscimo. null sem tabela. */
export function variacaoPreco(precoTabela: number | null, precoCobrado: number): number | null {
  if (precoTabela === null || precoTabela <= 0) return null;
  return (precoCobrado - precoTabela) / precoTabela;
}

/** O preço difere da tabela (em centavos)? Sem tabela cadastrada, o preço é sempre "livre" e exige motivo. */
export function precoDifereDaTabela(precoTabela: number | null, precoCobrado: number): boolean {
  if (precoTabela === null) return true;
  return Math.round(precoTabela * 100) !== Math.round(precoCobrado * 100);
}

/** Total e lucro estimado do carrinho. Preço ou quantidade em branco conta como zero no total e não entra no lucro. */
export function resumirCarrinho(itens: readonly ItemCalculo[]): { total: number; lucro: number; itensSemCusto: number } {
  let total = 0;
  let lucro = 0;
  let itensSemCusto = 0;
  for (const i of itens) {
    const preco = numeroOuZero(i.precoUnitario);
    const quantidade = numeroOuZero(i.quantidade);
    total += preco * quantidade;
    if (i.custo === null) itensSemCusto += 1;
    // Sem isto, o item à espera do preço apareceria como prejuízo do custo inteiro.
    else if (Number.isFinite(i.precoUnitario)) lucro += (preco - i.custo) * quantidade;
  }
  return { total: arredondar(total), lucro: arredondar(lucro), itensSemCusto };
}

export function rotuloVariacao(v: number): string {
  const pct = Math.abs(v * 100).toFixed(1).replace(".", ",");
  return v < 0 ? `${pct}% de desconto` : `${pct}% acima da tabela`;
}

/** Data local no formato YYYY-MM-DD (o `toISOString` usaria UTC e viraria o dia à noite). */
export function dataLocalISO(d: Date = new Date()): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
