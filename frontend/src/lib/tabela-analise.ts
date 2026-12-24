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
  /** Unidade mostrada junto do valor na tabela e no filtro da coluna (ex.: " A", '"'). */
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
    chave: "medida", rotulo: "Medida",
    extrair: (nome) => formatarMedida(extrairMedida(nome)) || null,
    ordem: (nome) => { const m = extrairMedida(nome); return m ? m.aro * 1_000_000 + m.largura * 100 + (m.perfil ?? 0) : null; },
  },
  { chave: "aro", rotulo: "Aro", sufixo: '"', extrair: (nome) => String(extrairMedida(nome)?.aro ?? "") || null },
  { chave: "largura", rotulo: "Largura", sufixo: " mm", extrair: (nome) => String(extrairMedida(nome)?.largura ?? "") || null },
  { chave: "perfil", rotulo: "Perfil", sufixo: "%", extrair: (nome) => String(extrairMedida(nome)?.perfil ?? "") || null },
  { chave: "tipo", rotulo: "Tipo", extrair: (_n, categoria) => (categoria === "Pneu remold" ? "Remold" : "Novo") },
];

const ATRIBUTOS_BATERIA: readonly Atributo[] = [
  { chave: "amperagem", rotulo: "Amperagem", sufixo: " A", extrair: (nome) => pegar(/\b(\d{2,3})\s*A(?:h)?\b/i, nome) },
  { chave: "marca", rotulo: "Marca", extrair: (nome) => pegar(/^Bateria\s+(\S+)/i, nome) },
];

const ATRIBUTOS_OLEO: readonly Atributo[] = [
  {
    chave: "viscosidade", rotulo: "Viscosidade",
    // "5W30", "5w-30" e "5W-30" viram "5W-30"; "W80" fica como está.
    extrair: (nome) => {
      const m = /\b(\d{1,2})\s*W\s*-?\s*(\d{2})\b/i.exec(nome);
      if (m) return `${m[1]}W-${m[2]}`;
      return pegar(/\b(W\d{2})\b/i, nome)?.toUpperCase() ?? null;
    },
  },
];

const ATRIBUTOS_CAMARA: readonly Atributo[] = [
  { chave: "aro", rotulo: "Aro", sufixo: '"', extrair: (nome) => pegar(/^Câmara de ar\s+(\d{2})\b/i, nome) },
  { chave: "aplicacao", rotulo: "Aplicação", extrair: (nome) => (/\bmoto\b|\b(MG|RG|MJ)-\d{2}\b/i.test(nome) ? "Moto" : "Carro") },
];

const ATRIBUTOS_RODA: readonly Atributo[] = [
  { chave: "aro", rotulo: "Aro", sufixo: '"', extrair: (nome) => pegar(/\bAro\s+(\d{2})\b/i, nome) },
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

/** Chave da coluna numérica que cada métrica do painel ordena. */
export const COLUNA_DA_METRICA: Record<Metrica, string> = {
  faturamento: "receita",
  lucro: "lucro",
  margem: "margem",
  vendas: "unidades",
};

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

/** Totais de cada tipo, para os blocos de escolha no topo do popup. */
export function totaisPorTipo(produtos: readonly MargemProduto[]): Array<{ tipo: Tipo; totais: Totais }> {
  return TIPOS.map((tipo) => ({
    tipo,
    totais: totalizar(tipo.id === "resumo" ? produtos : produtos.filter((p) => tipo.categorias.includes(p.categoria))),
  })).filter((x) => x.tipo.id === "resumo" || x.totais.linhas > 0);
}
