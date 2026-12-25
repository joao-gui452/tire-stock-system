/** Números no formato brasileiro. Módulo puro, sem ambiente: as regras testadas importam daqui. */
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatarMoeda = (v: number | null): string => (v === null ? "—" : brl.format(v));
export const formatarPercentual = (v: number | null): string => (v === null ? "—" : `${(v * 100).toFixed(0)}%`);
