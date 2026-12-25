/**
 * Núcleo puro das tabelas "estilo planilha" das Análises: filtro por coluna (AutoFiltro do Excel),
 * ordenação e contagem. Não conhece produtos: funciona com qualquer linha `T` descrita por colunas.
 */

export type TipoColuna = "texto" | "numero" | "moeda" | "percentual";
export type Direcao = "asc" | "desc";

export interface ColunaDados<T> {
  /** Identificador único da coluna na tabela. */
  chave: string;
  rotulo: string;
  /**
   * texto → filtro por lista de valores; numero/moeda/percentual → filtro mínimo/máximo.
   * Em "percentual" o valor é uma fração (0,25 = 25 %); os campos mínimo/máximo do filtro são em %.
   */
  tipo: TipoColuna;
  /** Valor da célula; null/undefined = vazio. */
  valor: (linha: T) => string | number | null | undefined;
  /** Célula com vários valores (ex.: "Custo, Preço"): o filtro lista cada um e basta ter um dos marcados. */
  valores?: (linha: T) => readonly string[];
  /** Chave de ordenação quando o valor não ordena direito (ex.: medida do pneu). */
  ordem?: (linha: T) => number | null;
}

/** Faixa numérica (texto dos inputs; vazio = sem limite). */
export interface Faixa {
  min: string;
  max: string;
}

/**
 * Filtros por coluna.
 * - `valores`: colunas de texto → conjunto de valores permitidos (coluna ausente = sem filtro).
 *   O texto vazio ("") representa células sem valor, mostradas como "(vazio)".
 * - `faixas`: colunas numéricas → mínimo e máximo.
 */
export interface Filtros {
  valores: Record<string, readonly string[]>;
  faixas: Record<string, Faixa>;
}

export const FILTROS_VAZIOS: Filtros = { valores: {}, faixas: {} };

/** Rótulo do valor vazio nas listas de filtro. */
export const ROTULO_VAZIO = "(vazio)";

export const ehNumerica = (tipo: TipoColuna): boolean => tipo !== "texto";

function faixaAtiva(f: Faixa | undefined): boolean {
  return f !== undefined && (f.min.trim() !== "" || f.max.trim() !== "");
}

export function colunaFiltrada(f: Filtros, col: Pick<ColunaDados<unknown>, "chave" | "tipo">): boolean {
  return ehNumerica(col.tipo) ? faixaAtiva(f.faixas[col.chave]) : f.valores[col.chave] !== undefined;
}

export function temFiltro(f: Filtros): boolean {
  return Object.keys(f.valores).length > 0 || Object.values(f.faixas).some(faixaAtiva);
}

function numero(texto: string): number | null {
  const n = Number(texto.replace(",", "."));
  return texto.trim() !== "" && Number.isFinite(n) ? n : null;
}

/** Valor de texto da célula ("" quando vazio). */
export function valorTexto<T>(col: ColunaDados<T>, linha: T): string {
  const v = col.valor(linha);
  return v === null || v === undefined ? "" : String(v);
}

const valoresDaCelula = <T>(col: ColunaDados<T>, linha: T): readonly string[] => col.valores?.(linha) ?? [valorTexto(col, linha)];

function valorNumerico<T>(col: ColunaDados<T>, linha: T): number | null {
  const v = col.valor(linha);
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return col.tipo === "percentual" ? v * 100 : v;
}

/** Valores distintos de uma coluna para a lista do filtro (ordem natural); vazio por último. */
export function valoresDaColuna<T>(linhas: readonly T[], col: ColunaDados<T>): string[] {
  const set = new Set(linhas.flatMap((l) => valoresDaCelula(col, l)));
  const vazio = set.delete("");
  const lista = [...set].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  return vazio ? [...lista, ""] : lista;
}

export function filtrar<T>(linhas: readonly T[], colunas: readonly ColunaDados<T>[], f: Filtros): T[] {
  const listas = colunas.flatMap((col) => {
    const v = f.valores[col.chave];
    return v === undefined || ehNumerica(col.tipo) ? [] : [{ col, set: new Set(v) }];
  });
  const faixas = colunas.flatMap((col) => {
    const faixa = f.faixas[col.chave];
    if (!ehNumerica(col.tipo) || !faixa || !faixaAtiva(faixa)) return [];
    return [{ col, min: numero(faixa.min), max: numero(faixa.max) }];
  });
  return linhas.filter((l) => {
    if (listas.some(({ col, set }) => !valoresDaCelula(col, l).some((v) => set.has(v)))) return false;
    return faixas.every(({ col, min, max }) => {
      const v = valorNumerico(col, l);
      if (v === null) return false; // sem valor (ex.: margem sem custo) não passa por faixa
      return (min === null || v >= min) && (max === null || v <= max);
    });
  });
}

/** Ordena sem mutar. Vazios vão sempre para o fim; empate mantém a ordem original. */
export function ordenar<T>(linhas: readonly T[], col: ColunaDados<T>, dir: Direcao): T[] {
  const sinal = dir === "asc" ? 1 : -1;
  const chave = (l: T): string | number | null => {
    const v = col.ordem ? col.ordem(l) : col.valor(l);
    return v === undefined || v === "" ? null : v;
  };
  return linhas
    .map((l, i) => ({ l, i, v: chave(l) }))
    .sort((a, b) => {
      if (a.v === null && b.v === null) return a.i - b.i;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      const cmp = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "pt-BR", { numeric: true });
      return cmp !== 0 ? cmp * sinal : a.i - b.i;
    })
    .map((x) => x.l);
}
