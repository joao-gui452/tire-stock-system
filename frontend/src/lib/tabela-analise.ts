import type { MargemProduto } from "@borracharia/shared";

/** Medida de pneu: 175/70 R13 = largura 175 mm, perfil 70 %, aro 13". */
export interface Medida {
  largura: number;
  perfil: number | null;
  aro: number;
}

/**
 * Lê a medida do nome. Aceita "1757013" (formato da planilha), "175/70 R13" e "185R14".
 * Devolve null se o nome não parece um pneu com medida (ex.: "Aro 15 liga").
 */
export function extrairMedida(nome: string): Medida | null {
  const barra = /(\d{3})\s*\/\s*(\d{2})\s*R\s*(\d{2})/i.exec(nome);
  if (barra) return { largura: Number(barra[1]), perfil: Number(barra[2]), aro: Number(barra[3]) };
  const compacta = /\b(\d{3})(\d{2})(\d{2})\b/.exec(nome);
  if (compacta) return { largura: Number(compacta[1]), perfil: Number(compacta[2]), aro: Number(compacta[3]) };
  const semPerfil = /\b(\d{3})\s*R\s*(\d{2})\b/i.exec(nome);
  if (semPerfil) return { largura: Number(semPerfil[1]), perfil: null, aro: Number(semPerfil[2]) };
  return null;
}

export function formatarMedida(m: Medida | null): string {
  if (!m) return "";
  return m.perfil === null ? `${m.largura} R${m.aro}` : `${m.largura}/${m.perfil} R${m.aro}`;
}

export type Metrica = "faturamento" | "lucro" | "margem" | "vendas";
export type ColunaOrdem = "nome" | "categoria" | "medida" | "unidades" | "receita" | "lucro" | "margem";

/** Qual coluna ordena a tabela quando o usuário abre cada cartão. */
export const COLUNA_DA_METRICA: Record<Metrica, ColunaOrdem> = {
  faturamento: "receita",
  lucro: "lucro",
  margem: "margem",
  vendas: "unidades",
};

export interface LinhaTabela extends MargemProduto {
  medida: Medida | null;
  medidaTexto: string;
  ehPneu: boolean;
}

export function montarLinhas(produtos: readonly MargemProduto[]): LinhaTabela[] {
  return produtos.map((p) => {
    const ehPneu = p.categoria === "Pneu" || p.categoria === "Pneu remold";
    const medida = ehPneu ? extrairMedida(p.nome) : null;
    return { ...p, medida, medidaTexto: formatarMedida(medida), ehPneu };
  });
}

/** Valor "todos" dos selects é a string vazia; "PNEUS" junta novos e remold. */
export const GRUPO_PNEUS = "PNEUS";

export interface Filtros {
  texto: string;
  /** "" = todas, GRUPO_PNEUS = Pneu + Pneu remold, ou o nome exato da categoria. */
  categoria: string;
  aro: string;
  largura: string;
  perfil: string;
  /** Mínimos numéricos (texto do input; vazio = sem filtro). */
  minUnidades: string;
  minReceita: string;
  minLucro: string;
  /** Margem mínima em % (ex.: "30"). */
  minMargem: string;
}

export const FILTROS_VAZIOS: Filtros = {
  texto: "", categoria: "", aro: "", largura: "", perfil: "",
  minUnidades: "", minReceita: "", minLucro: "", minMargem: "",
};

function numero(texto: string): number | null {
  const n = Number(texto.replace(",", "."));
  return texto.trim() !== "" && Number.isFinite(n) ? n : null;
}

const semAcento = (s: string): string => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function filtrar(linhas: readonly LinhaTabela[], f: Filtros): LinhaTabela[] {
  const texto = semAcento(f.texto.trim());
  const minUn = numero(f.minUnidades);
  const minRec = numero(f.minReceita);
  const minLuc = numero(f.minLucro);
  const minMar = numero(f.minMargem);
  return linhas.filter((l) => {
    if (texto && !semAcento(`${l.nome} ${l.categoria} ${l.medidaTexto}`).includes(texto)) return false;
    if (f.categoria === GRUPO_PNEUS ? !l.ehPneu : f.categoria !== "" && l.categoria !== f.categoria) return false;
    if (f.aro && String(l.medida?.aro ?? "") !== f.aro) return false;
    if (f.largura && String(l.medida?.largura ?? "") !== f.largura) return false;
    if (f.perfil && String(l.medida?.perfil ?? "") !== f.perfil) return false;
    if (minUn !== null && l.unidades < minUn) return false;
    if (minRec !== null && l.receita < minRec) return false;
    if (minLuc !== null && l.lucro < minLuc) return false;
    if (minMar !== null && (l.margem === null || l.margem * 100 < minMar)) return false;
    return true;
  });
}

export type Direcao = "asc" | "desc";

function valorOrdem(l: LinhaTabela, col: ColunaOrdem): string | number | null {
  switch (col) {
    case "nome": return l.nome;
    case "categoria": return l.categoria;
    case "medida": return l.medida ? l.medida.aro * 1_000_000 + l.medida.largura * 100 + (l.medida.perfil ?? 0) : null;
    case "unidades": return l.unidades;
    case "receita": return l.receita;
    case "lucro": return l.lucro;
    case "margem": return l.margem;
  }
}

/** Ordena sem mutar. Valores vazios (null) vão sempre para o fim, em qualquer direção. */
export function ordenar(linhas: readonly LinhaTabela[], col: ColunaOrdem, dir: Direcao): LinhaTabela[] {
  const sinal = dir === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => {
    const va = valorOrdem(a, col);
    const vb = valorOrdem(b, col);
    if (va === null && vb === null) return a.nome.localeCompare(b.nome, "pt-BR");
    if (va === null) return 1;
    if (vb === null) return -1;
    const cmp = typeof va === "string" && typeof vb === "string" ? va.localeCompare(vb, "pt-BR") : Number(va) - Number(vb);
    return cmp !== 0 ? cmp * sinal : a.nome.localeCompare(b.nome, "pt-BR");
  });
}

export interface Totais {
  linhas: number;
  unidades: number;
  receita: number;
  lucro: number;
  /** lucro ÷ receita dos itens com custo; null se nenhum tinha custo. */
  margem: number | null;
}

/** Soma o que está visível. A margem ignora a receita sem custo (igual ao backend). */
export function totalizar(linhas: readonly LinhaTabela[]): Totais {
  let unidades = 0;
  let receita = 0;
  let lucro = 0;
  let receitaComCusto = 0;
  for (const l of linhas) {
    unidades += l.unidades;
    receita += l.receita;
    lucro += l.lucro;
    receitaComCusto += l.receita - l.receitaSemCusto;
  }
  return {
    linhas: linhas.length,
    unidades,
    receita: Math.round(receita * 100) / 100,
    lucro: Math.round(lucro * 100) / 100,
    margem: receitaComCusto > 0 ? lucro / receitaComCusto : null,
  };
}

/** Valores distintos (ordenados) para alimentar os selects de tamanho. */
export function opcoesMedida(linhas: readonly LinhaTabela[], campo: keyof Medida): string[] {
  const set = new Set<number>();
  for (const l of linhas) {
    const v = l.medida?.[campo];
    if (v !== null && v !== undefined) set.add(v);
  }
  return [...set].sort((a, b) => a - b).map(String);
}
