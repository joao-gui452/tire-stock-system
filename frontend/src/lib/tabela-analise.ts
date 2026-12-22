import type { Categoria, MargemProduto } from "@borracharia/shared";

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

// ─── Tipos de produto e seus atributos ─────────────────────────────────

/** Característica própria de um tipo (medida do pneu, amperagem da bateria…), lida do nome. */
export interface Atributo {
  chave: string;
  rotulo: string;
  /** Texto do valor, sem unidade; null se o nome não informa. */
  extrair: (nome: string, categoria: Categoria) => string | null;
  /** Aparece como coluna da tabela. */
  coluna: boolean;
  /** Aparece como filtro (lista de valores que existem nos produtos). */
  filtro: boolean;
  /** Unidade mostrada junto do valor nos filtros e na tabela (ex.: " A", '"'). */
  sufixo?: string;
  /** Chave numérica de ordenação quando o texto não ordena direito (ex.: medida do pneu). */
  ordem?: (nome: string) => number | null;
}

export type TipoId = "resumo" | "pneus" | "baterias" | "oleos" | "camaras" | "rodas" | "outros";

export interface Tipo {
  id: TipoId;
  rotulo: string;
  icone: string;
  categorias: readonly Categoria[];
  atributos: readonly Atributo[];
}

const pegar = (re: RegExp, nome: string): string | null => re.exec(nome)?.[1] ?? null;

const ATRIBUTOS_PNEU: readonly Atributo[] = [
  {
    chave: "medida", rotulo: "Medida", coluna: true, filtro: false,
    extrair: (nome) => formatarMedida(extrairMedida(nome)) || null,
    ordem: (nome) => { const m = extrairMedida(nome); return m ? m.aro * 1_000_000 + m.largura * 100 + (m.perfil ?? 0) : null; },
  },
  { chave: "aro", rotulo: "Aro", coluna: false, filtro: true, sufixo: '"', extrair: (nome) => String(extrairMedida(nome)?.aro ?? "") || null },
  { chave: "largura", rotulo: "Largura", coluna: false, filtro: true, sufixo: " mm", extrair: (nome) => String(extrairMedida(nome)?.largura ?? "") || null },
  { chave: "perfil", rotulo: "Perfil", coluna: false, filtro: true, sufixo: "%", extrair: (nome) => String(extrairMedida(nome)?.perfil ?? "") || null },
  { chave: "tipo", rotulo: "Tipo", coluna: true, filtro: true, extrair: (_n, categoria) => (categoria === "Pneu remold" ? "Remold" : "Novo") },
];

const ATRIBUTOS_BATERIA: readonly Atributo[] = [
  { chave: "amperagem", rotulo: "Amperagem", coluna: true, filtro: true, sufixo: " A", extrair: (nome) => pegar(/\b(\d{2,3})\s*A(?:h)?\b/i, nome) },
  { chave: "marca", rotulo: "Marca", coluna: true, filtro: true, extrair: (nome) => pegar(/^Bateria\s+(\S+)/i, nome) },
];

const ATRIBUTOS_OLEO: readonly Atributo[] = [
  {
    chave: "viscosidade", rotulo: "Viscosidade", coluna: true, filtro: true,
    // "5W30", "5w-30" e "5W-30" viram "5W-30"; "W80" fica como está.
    extrair: (nome) => {
      const m = /\b(\d{1,2})\s*W\s*-?\s*(\d{2})\b/i.exec(nome);
      if (m) return `${m[1]}W-${m[2]}`;
      return pegar(/\b(W\d{2})\b/i, nome)?.toUpperCase() ?? null;
    },
  },
];

const ATRIBUTOS_CAMARA: readonly Atributo[] = [
  { chave: "aro", rotulo: "Aro", coluna: true, filtro: true, sufixo: '"', extrair: (nome) => pegar(/^Câmara de ar\s+(\d{2})\b/i, nome) },
  { chave: "aplicacao", rotulo: "Aplicação", coluna: true, filtro: true, extrair: (nome) => (/\bmoto\b|\b(MG|RG|MJ)-\d{2}\b/i.test(nome) ? "Moto" : "Carro") },
];

const ATRIBUTOS_RODA: readonly Atributo[] = [
  { chave: "aro", rotulo: "Aro", coluna: true, filtro: true, sufixo: '"', extrair: (nome) => pegar(/\bAro\s+(\d{2})\b/i, nome) },
];

export const TIPOS: readonly Tipo[] = [
  { id: "resumo", rotulo: "Resumo", icone: "📊", categorias: [], atributos: [] },
  { id: "pneus", rotulo: "Pneus", icone: "🛞", categorias: ["Pneu", "Pneu remold"], atributos: ATRIBUTOS_PNEU },
  { id: "baterias", rotulo: "Baterias", icone: "🔋", categorias: ["Bateria"], atributos: ATRIBUTOS_BATERIA },
  { id: "oleos", rotulo: "Óleos", icone: "🛢️", categorias: ["Óleo"], atributos: ATRIBUTOS_OLEO },
  { id: "camaras", rotulo: "Câmaras", icone: "⭕", categorias: ["Câmara de ar"], atributos: ATRIBUTOS_CAMARA },
  { id: "rodas", rotulo: "Rodas", icone: "⚙️", categorias: ["Roda"], atributos: ATRIBUTOS_RODA },
  { id: "outros", rotulo: "Outros", icone: "📦", categorias: ["Outros"], atributos: [] },
];

export function tipoPorId(id: TipoId): Tipo {
  return TIPOS.find((t) => t.id === id) ?? (TIPOS[0] as Tipo);
}

// ─── Linhas, filtros, ordenação, totais ────────────────────────────────

export interface LinhaTabela extends MargemProduto {
  /** Valor de cada atributo do tipo (chave → texto), null quando o nome não informa. */
  atributos: Record<string, string | null>;
}

/** Linhas de um tipo. No resumo entram todos os produtos, sem atributos específicos. */
export function montarLinhas(produtos: readonly MargemProduto[], tipo: Tipo): LinhaTabela[] {
  const doTipo = tipo.id === "resumo" ? produtos : produtos.filter((p) => tipo.categorias.includes(p.categoria));
  return doTipo.map((p) => ({
    ...p,
    atributos: Object.fromEntries(tipo.atributos.map((a) => [a.chave, a.extrair(p.nome, p.categoria)])),
  }));
}

export interface Filtros {
  texto: string;
  /** Só usado no Resumo: "" = todas ou o nome exato da categoria. */
  categoria: string;
  /** Filtro por atributo (chave → valor escolhido; "" ou ausente = todos). */
  atributos: Record<string, string>;
  /** Mínimos numéricos (texto do input; vazio = sem filtro). */
  minUnidades: string;
  minReceita: string;
  minLucro: string;
  /** Margem mínima em % (ex.: "30"). */
  minMargem: string;
}

export const FILTROS_VAZIOS: Filtros = {
  texto: "", categoria: "", atributos: {}, minUnidades: "", minReceita: "", minLucro: "", minMargem: "",
};

export function temFiltro(f: Filtros): boolean {
  return f.texto !== "" || f.categoria !== "" || Object.values(f.atributos).some((v) => v !== "")
    || f.minUnidades !== "" || f.minReceita !== "" || f.minLucro !== "" || f.minMargem !== "";
}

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
  const escolhidos = Object.entries(f.atributos).filter(([, v]) => v !== "");
  return linhas.filter((l) => {
    const atributosTexto = Object.values(l.atributos).filter(Boolean).join(" ");
    if (texto && !semAcento(`${l.nome} ${l.categoria} ${atributosTexto}`).includes(texto)) return false;
    if (f.categoria !== "" && l.categoria !== f.categoria) return false;
    if (escolhidos.some(([chave, v]) => l.atributos[chave] !== v)) return false;
    if (minUn !== null && l.unidades < minUn) return false;
    if (minRec !== null && l.receita < minRec) return false;
    if (minLuc !== null && l.lucro < minLuc) return false;
    if (minMar !== null && (l.margem === null || l.margem * 100 < minMar)) return false;
    return true;
  });
}

export type Direcao = "asc" | "desc";
/** "nome" | "categoria" | "unidades" | "receita" | "lucro" | "margem" | "attr:<chave>". */
export type ColunaOrdem = string;

export const COLUNA_DA_METRICA: Record<Metrica, ColunaOrdem> = {
  faturamento: "receita",
  lucro: "lucro",
  margem: "margem",
  vendas: "unidades",
};

function valorOrdem(l: LinhaTabela, col: ColunaOrdem, tipo: Tipo): string | number | null {
  if (col.startsWith("attr:")) {
    const chave = col.slice(5);
    const attr = tipo.atributos.find((a) => a.chave === chave);
    if (attr?.ordem) return attr.ordem(l.nome);
    const v = l.atributos[chave] ?? null;
    if (v === null) return null;
    const n = Number.parseFloat(v);
    return Number.isFinite(n) && /^\d/.test(v) ? n : v;
  }
  switch (col) {
    case "nome": return l.nome;
    case "categoria": return l.categoria;
    case "unidades": return l.unidades;
    case "receita": return l.receita;
    case "lucro": return l.lucro;
    case "margem": return l.margem;
    default: return null;
  }
}

/** Ordena sem mutar. Valores vazios (null) vão sempre para o fim, em qualquer direção. */
export function ordenar(linhas: readonly LinhaTabela[], col: ColunaOrdem, dir: Direcao, tipo: Tipo): LinhaTabela[] {
  const sinal = dir === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => {
    const va = valorOrdem(a, col, tipo);
    const vb = valorOrdem(b, col, tipo);
    if (va === null && vb === null) return a.nome.localeCompare(b.nome, "pt-BR");
    if (va === null) return 1;
    if (vb === null) return -1;
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR", { numeric: true });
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
export function totalizar(linhas: readonly MargemProduto[]): Totais {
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

/** Valores distintos de um atributo, ordenados (números como números), para os selects de filtro. */
export function opcoesAtributo(linhas: readonly LinhaTabela[], chave: string): string[] {
  const set = new Set<string>();
  for (const l of linhas) {
    const v = l.atributos[chave];
    if (v) set.add(v);
  }
  return [...set].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}

/** Totais de cada tipo, para os blocos de escolha no topo do popup. */
export function totaisPorTipo(produtos: readonly MargemProduto[]): Array<{ tipo: Tipo; totais: Totais }> {
  return TIPOS.map((tipo) => ({
    tipo,
    totais: totalizar(tipo.id === "resumo" ? produtos : produtos.filter((p) => tipo.categorias.includes(p.categoria))),
  })).filter((x) => x.tipo.id === "resumo" || x.totais.linhas > 0);
}
