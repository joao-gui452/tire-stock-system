import type { Categoria, CategoriaPadrao, Veiculo } from "@borracharia/shared";
import type { Celula } from "./tipos.js";

/** Nome para exibição: espaços colapsados e aparado. */
export const limparNome = (nome: string): string => nome.replace(/\s+/g, " ").trim();

/** Chave de comparação: sem acento, sem caixa, espaços colapsados. */
export const chaveNome = (nome: string): string =>
  limparNome(nome).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export type MotivoPreco = "vazio" | "placeholder" | "zero" | "negativo";

export interface PrecoLimpo {
  valor: number | null;
  descarte: MotivoPreco | null;
}

/** Converte célula de preço em número ≥ 0,01; qualquer outra coisa vira null com o motivo. */
export function limparPreco(v: Celula): PrecoLimpo {
  if (v === null) return { valor: null, descarte: "vazio" };
  const numero = typeof v === "number" ? v : /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(",", ".")) : Number.NaN;
  if (Number.isNaN(numero)) return { valor: null, descarte: v.toString().trim() === "" ? "vazio" : "placeholder" };
  if (numero < 0) return { valor: null, descarte: "negativo" };
  const arredondado = Math.round(numero * 100) / 100;
  if (arredondado === 0) return { valor: null, descarte: "zero" };
  return { valor: arredondado, descarte: null };
}

/** Quantidade inteira positiva, ou null. */
export function limparQuantidade(v: Celula): number | null {
  const n = typeof v === "number" ? v : v !== null && /^\d+$/.test(v.trim()) ? Number(v.trim()) : Number.NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

const VEICULOS_POR_CHAVE: Record<string, Veiculo> = {
  carro: "Carro",
  moto: "Moto",
  van: "Van",
  caminhonete: "Caminhonete",
  outros: "Outros",
};

export function normalizarVeiculo(v: Celula): Veiculo | null {
  if (v === null) return null;
  return VEICULOS_POR_CHAVE[chaveNome(String(v))] ?? null;
}

export function normalizarEntradaSaida(v: Celula): "ENTRADA" | "SAIDA" | null {
  if (v === null) return null;
  const c = chaveNome(String(v));
  if (c === "entrada") return "ENTRADA";
  if (c === "saida") return "SAIDA";
  return null;
}

/** Categorias que a importação reconhece, mas que a loja pode ainda não ter criado. */
const CATEGORIAS_NOVAS = ["Filtro", "Fluidos e sprays"] as const;
export type CategoriaInferida = CategoriaPadrao | (typeof CATEGORIAS_NOVAS)[number];

const FLUIDO = /\b(oleo|fluido) (de |para |p\/ ?)?freios?\b|\bfluidos?\b|\bspray\b|\bdesengripante\b|\barrefecimento\b|\baditivo\b.*\bradiador\b/;
/** Fluido de direção, câmbio ou transmissão é um uso do óleo (docs/CARACTERISTICAS.md). */
const FLUIDO_QUE_E_OLEO = /\bfluido\b(?!.*\bfreios?\b).*\b(direcao|hidraulic[oa]|cambio|transmissao)\b/;

/** Categoria deduzida do nome (a planilha antiga não tinha categoria). */
export function inferirCategoria(nome: string): CategoriaInferida {
  const c = chaveNome(nome);
  if (/remold/.test(c)) return "Pneu remold";
  if (/camara/.test(c)) return "Câmara de ar";
  if (/bateria/.test(c)) return "Bateria";
  if (/\bfiltros?\b/.test(c)) return "Filtro";
  if (FLUIDO.test(c) && !FLUIDO_QUE_E_OLEO.test(c)) return "Fluidos e sprays";
  if (/\baro\b|\broda\b/.test(c)) return "Roda";
  if (/oleo|\d+w\d+|lubrax|shell/.test(c) || FLUIDO_QUE_E_OLEO.test(c)) return "Óleo";
  if (/pneu|^\d{6,7}\b/.test(c)) return "Pneu";
  return "Outros";
}

/** Categoria em que o produto será gravado: Filtro e Fluidos e sprays viram Outros se a loja não as tiver (ou as ocultou). */
export function categoriaParaGravar(inferida: string, categorias: readonly Categoria[]): Categoria | undefined {
  const achar = (nome: string) => categorias.find((c) => c.ativa && chaveNome(c.nome) === chaveNome(nome));
  return achar(inferida) ?? (CATEGORIAS_NOVAS.some((n) => n === inferida) ? achar("Outros") : undefined);
}

const EXCEL_EPOCA_UNIX = 25569; // serial do Excel de 1970-01-01
const SERIAL_MIN = 36526; // 2000-01-01
const SERIAL_MAX = 73051; // 2099-12-31

/** Serial do Excel → "YYYY-MM-DDTHH:MM:SS" (relógio de parede, sem fuso); null se fora do intervalo plausível. */
export function serialParaDataLocal(v: Celula): string | null {
  if (typeof v !== "number" || v < SERIAL_MIN || v > SERIAL_MAX) return null;
  const ms = Math.round((v - EXCEL_EPOCA_UNIX) * 86_400) * 1000;
  return new Date(ms).toISOString().slice(0, 19);
}
