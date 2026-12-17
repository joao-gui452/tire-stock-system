export function arredondar(valor: number, casas: number): number {
  const f = 10 ** casas;
  return Math.round((valor + Number.EPSILON) * f) / f;
}

/** Formata para pt-BR sem zeros à direita (0,8 · 12 · 1,25). */
export function formatarNumero(valor: number, casasMax = 2): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: casasMax }).format(valor);
}
