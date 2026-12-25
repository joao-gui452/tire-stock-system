import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatarDataHoraIso, formatarDataIso } from "@/lib/datas";
import { env } from "@/lib/env";

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

export { formatarMoeda, formatarPercentual } from "@/lib/numeros";
/** dd/mm/aaaa HH:mm no fuso do negócio, independente do idioma do navegador. */
export const formatarDataHora = (iso: string): string => formatarDataHoraIso(iso, env.FUSO_HORARIO);
/** dd/mm/aaaa (aceita data ISO pura ou instante ISO 8601). */
export const formatarData = (iso: string): string => formatarDataIso(iso, env.FUSO_HORARIO);
