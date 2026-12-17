const MS_POR_DIA = 86_400_000;

/** Ticket médio = total gasto ÷ compras (0 sem compras), arredondado a centavos. */
export function ticketMedio(totalGasto: number, qtdCompras: number): number {
  return qtdCompras > 0 ? Math.round((totalGasto / qtdCompras) * 100) / 100 : 0;
}

/** Dias inteiros desde a última compra; null se nunca comprou. */
export function diasSemComprar(ultimaCompraEm: Date | null, agora: Date): number | null {
  if (!ultimaCompraEm) return null;
  return Math.max(0, Math.floor((agora.getTime() - ultimaCompraEm.getTime()) / MS_POR_DIA));
}
