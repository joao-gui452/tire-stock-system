import { arredondar } from "./numeros.js";

export interface EntradaGiro {
  unidadesVendidas: number;
  saldo: number;
  diasPeriodo: number;
  custo: number | null;
}

export interface ResultadoGiro {
  giro: number | null;
  diasCobertura: number | null;
  parado: boolean;
  capitalParado: number | null;
}

export function calcularGiro(e: EntradaGiro): ResultadoGiro {
  const saldo = Math.max(0, e.saldo);
  const parado = saldo > 0 && e.unidadesVendidas === 0;
  return {
    giro: saldo > 0 ? arredondar(e.unidadesVendidas / saldo, 2) : null,
    diasCobertura:
      e.unidadesVendidas > 0 && e.diasPeriodo > 0 ? arredondar(saldo / (e.unidadesVendidas / e.diasPeriodo), 1) : null,
    parado,
    capitalParado: parado && e.custo !== null ? arredondar(saldo * e.custo, 2) : null,
  };
}
