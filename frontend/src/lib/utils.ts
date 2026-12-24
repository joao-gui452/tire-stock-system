import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatarDataHoraIso, formatarDataIso } from "@/lib/datas";
import { env } from "@/lib/env";

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatarMoeda = (v: number | null): string => (v === null ? "—" : brl.format(v));
export const formatarPercentual = (v: number | null): string => (v === null ? "—" : `${(v * 100).toFixed(0)}%`);
/** dd/mm/aaaa HH:mm no fuso do negócio, independente do idioma do navegador. */
export const formatarDataHora = (iso: string): string => formatarDataHoraIso(iso, env.FUSO_HORARIO);
/** dd/mm/aaaa (aceita data ISO pura ou instante ISO 8601). */
export const formatarData = (iso: string): string => formatarDataIso(iso, env.FUSO_HORARIO);
