import type { Periodo, PeriodoQuery } from "@borracharia/shared";
import { ErroValidacao } from "../lib/erros.js";
import { PERIODO_PADRAO_DIAS } from "./config.js";

const MS_DIA = 86_400_000;

/** Data local (YYYY-MM-DD) de um instante, no fuso do negócio. */
export function dataNoFuso(instante: Date, fuso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
}

export function somarDias(dataISO: string, dias: number): string {
  const ms = Date.parse(`${dataISO}T00:00:00Z`) + dias * MS_DIA;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Dias corridos entre duas datas, contando as duas pontas. */
export function diasNoPeriodo(p: Periodo): number {
  return Math.round((Date.parse(`${p.ate}T00:00:00Z`) - Date.parse(`${p.de}T00:00:00Z`)) / MS_DIA) + 1;
}

/** Sem datas: últimos N dias terminando hoje. Só `de`: até hoje. Só `ate`: N dias até ele. */
export function resolverPeriodo(q: PeriodoQuery, hoje: string, diasPadrao = PERIODO_PADRAO_DIAS): Periodo {
  const ate = q.ate ?? hoje;
  const de = q.de ?? somarDias(ate, -(diasPadrao - 1));
  if (de > ate) throw new ErroValidacao("A data inicial não pode ser depois da final");
  return { de, ate };
}
