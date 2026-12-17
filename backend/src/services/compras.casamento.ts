import type { CandidatoProduto, StatusLinhaCompra } from "@borracharia/shared";
import { canonizarMedidas } from "./compras.parser.js";

/**
 * Casamento PURO entre o termo de uma linha e o cadastro de produtos.
 * Score = 0.75 × cobertura (quanto do que foi digitado existe no produto)
 *       + 0.25 × precisão (quanto do nome do produto foi mencionado).
 * Medida de pneu é comparada na forma canônica ("175/70 R13" = "1757013").
 */

export interface ProdutoParaCasar {
  id: string;
  nome: string;
  saldo: number;
  custo: number | null;
}

export interface ResultadoCasamento {
  status: StatusLinhaCompra;
  melhor: CandidatoProduto | null;
  alternativas: CandidatoProduto[];
}

const STOPWORDS = new Set(["de", "da", "do", "das", "dos", "para", "pra", "com", "e", "o", "a", "un", "und", "unid"]);
/** Palavras genéricas: pesam pouco para não decidir o casamento sozinhas. */
const PESO_GENERICO: Record<string, number> = { pneu: 0.3, novo: 0.3 };
const SINONIMOS: Record<string, string> = { remoldado: "remold", recapado: "remold", recap: "remold", camara: "camara" };

const LIMIAR_RESOLVIDA = 0.85;
const MARGEM_RESOLVIDA = 0.05;
const LIMIAR_AMBIGUA = 0.5;
const LIMIAR_ALTERNATIVA = 0.3;
const MAX_ALTERNATIVAS = 4;

export function normalizar(s: string): string {
  return canonizarMedidas(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function singular(t: string): string {
  return t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
}

export function tokens(s: string): string[] {
  return normalizar(s)
    .split(" ")
    .filter((t) => t.length > 0 && !STOPWORDS.has(t))
    .map((t) => SINONIMOS[singular(t)] ?? singular(t));
}

const peso = (t: string): number => PESO_GENERICO[t] ?? 1;
const ehMedida = (t: string): boolean => /^\d{7}$/.test(t);
const somenteLetras = (t: string): boolean => /^[a-z]+$/.test(t);

function distanciaAte1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restoA = a.slice(i);
  const restoB = b.slice(i);
  return restoA.slice(1) === restoB.slice(1) || restoA.slice(1) === restoB || restoA === restoB.slice(1);
}

/** Crédito de um token digitado contra o conjunto de tokens do produto (0, 0.7, 0.8 ou 1). */
function credito(t: string, doProduto: string[]): number {
  if (doProduto.includes(t)) return 1;
  if (t.length >= 4 && !/\d/.test(t) && doProduto.some((p) => !/\d/.test(p) && distanciaAte1(t, p))) return 0.8;
  if (t.length >= 3 && somenteLetras(t) && doProduto.some((p) => somenteLetras(p) && p.startsWith(t))) return 0.7;
  return 0;
}

export function pontuar(tokensTermo: string[], tokensProduto: string[], igualExato: boolean): number {
  if (igualExato) return 1;
  if (tokensTermo.length === 0 || tokensProduto.length === 0) return 0;
  const somaTermo = tokensTermo.reduce((s, t) => s + peso(t), 0);
  const cobertura = tokensTermo.reduce((s, t) => s + peso(t) * credito(t, tokensProduto), 0) / somaTermo;
  const somaProduto = tokensProduto.reduce((s, t) => s + peso(t), 0);
  const mencionados = tokensProduto.reduce((s, p) => s + (tokensTermo.some((t) => credito(t, [p]) > 0) ? peso(p) : 0), 0);
  let score = 0.75 * cobertura + 0.25 * (mencionados / somaProduto);
  const medidas = tokensTermo.filter(ehMedida);
  if (medidas.length > 0 && !medidas.some((m) => tokensProduto.includes(m))) score *= 0.5;
  return Math.min(1, Math.round(score * 1000) / 1000);
}

export function casar(termo: string, produtos: ProdutoParaCasar[]): ResultadoCasamento {
  const tTermo = tokens(termo);
  const normalizadoTermo = normalizar(termo);
  if (tTermo.length === 0) return { status: "NAO_ENCONTRADA", melhor: null, alternativas: [] };

  const pontuados: CandidatoProduto[] = produtos
    .map((p) => ({
      produtoId: p.id,
      nome: p.nome,
      score: pontuar(tTermo, tokens(p.nome), normalizar(p.nome) === normalizadoTermo),
      saldo: p.saldo,
      custo: p.custo,
    }))
    .filter((c) => c.score >= LIMIAR_ALTERNATIVA)
    .sort((a, b) => b.score - a.score || a.nome.localeCompare(b.nome, "pt-BR"));

  const [primeiro, segundo] = pontuados;
  if (!primeiro || primeiro.score < LIMIAR_AMBIGUA) {
    return { status: "NAO_ENCONTRADA", melhor: null, alternativas: pontuados.slice(0, MAX_ALTERNATIVAS) };
  }
  const resolvida = primeiro.score >= LIMIAR_RESOLVIDA && (!segundo || primeiro.score - segundo.score >= MARGEM_RESOLVIDA);
  return {
    status: resolvida ? "RESOLVIDA" : "AMBIGUA",
    melhor: primeiro,
    alternativas: pontuados.slice(1, 1 + MAX_ALTERNATIVAS),
  };
}
