import { JANELAS_DEMANDA, CASAS_TAXA } from "./config.js";
import { arredondar } from "./numeros.js";

/** Unidades vendidas nas janelas acumuladas, por chave = dias da janela. */
export type VendasPorJanela = Readonly<Record<number, number>>;

/**
 * Venda por dia = média ponderada das taxas de cada janela. Cada taxa divide pelo MENOR entre a janela
 * e o histórico disponível, para um sistema novo não parecer que vende menos do que vende.
 */
export function calcularVendaDiaria(
  vendas: VendasPorJanela,
  diasHistorico: number,
  janelas: ReadonlyArray<{ dias: number; peso: number }> = JANELAS_DEMANDA,
): number {
  if (diasHistorico < 1) return 0;
  let total = 0;
  for (const { dias, peso } of janelas) {
    const unidades = Math.max(0, vendas[dias] ?? 0);
    total += peso * (unidades / Math.min(dias, diasHistorico));
  }
  return arredondar(total, CASAS_TAXA);
}

/** Dias que o saldo dura no ritmo atual; null sem vendas (não dá para estimar). */
export function calcularDiasEstoque(saldo: number, vendaDia: number): number | null {
  if (vendaDia <= 0) return null;
  return arredondar(Math.max(0, saldo) / vendaDia, 1);
}
