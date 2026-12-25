/**
 * Paleta do sistema nos dois temas: fonte ÚNICA das cores. O tailwind.config transforma cada linha numa
 * variável CSS (`--cor-…`) e o tema escuro só troca os valores, então `bg-white`, `text-neutral-500` etc.
 * já funcionam nos dois temas sem `dark:`. Pares de contraste são conferidos em `paleta.test.ts`.
 *
 * Leia os nomes pelo PAPEL, não pela cor: no escuro `neutral-900` é o texto mais forte (quase branco)
 * e `bg-white` é a superfície dos cartões. `text-white` continua branco nos dois temas, para uso sobre
 * os fundos coloridos (`bg-marca`, `bg-red-600`), que nunca clareiam.
 */
export interface Cor { claro: string; escuro: string }

export const CLASSE_ESCURO = "escuro";

export const PALETA = {
  // Superfícies
  fundo: { claro: "#f6f6f4", escuro: "#121212" },
  superficie: { claro: "#ffffff", escuro: "#1e1e1e" },
  veu: { claro: "#171717", escuro: "#000000" },

  // Neutros: 50 a 200 são fundos e linhas; 300 é contorno de campo; 400 a 900 são textos.
  "neutral-50": { claro: "#fafafa", escuro: "#242424" },
  "neutral-100": { claro: "#f5f5f5", escuro: "#2b2b2b" },
  "neutral-200": { claro: "#e5e5e5", escuro: "#383838" },
  "neutral-300": { claro: "#d4d4d4", escuro: "#757575" },
  "neutral-400": { claro: "#a3a3a3", escuro: "#8f8f8f" },
  "neutral-500": { claro: "#6e6e6e", escuro: "#a8a8a8" },
  "neutral-600": { claro: "#525252", escuro: "#bdbdbd" },
  "neutral-700": { claro: "#404040", escuro: "#d4d4d4" },
  "neutral-800": { claro: "#262626", escuro: "#e5e5e5" },
  "neutral-900": { claro: "#171717", escuro: "#f5f5f5" },
  "fundo-neutral-300": { claro: "#d4d4d4", escuro: "#474747" },
  linha: { claro: "#e5e7eb", escuro: "#383838" }, // borda sem cor definida (`border`, `divide-y`)

  // Marca: texto/ícone/contorno e, à parte, o fundo dos botões (sempre com texto branco em cima).
  marca: { claro: "#e8590c", escuro: "#ff8f52" },
  "marca-escuro": { claro: "#c2410c", escuro: "#ffb48a" },
  "marca-claro": { claro: "#fff4ec", escuro: "#3d2113" },
  "fundo-marca": { claro: "#e8590c", escuro: "#c2410c" },
  "fundo-marca-escuro": { claro: "#c2410c", escuro: "#9a3412" },

  // Estados
  "red-50": { claro: "#fef2f2", escuro: "#341a1a" },
  "red-100": { claro: "#fee2e2", escuro: "#4a1f1f" },
  "red-300": { claro: "#fca5a5", escuro: "#a94442" },
  "red-600": { claro: "#d42020", escuro: "#ff8080" },
  "red-700": { claro: "#b91c1c", escuro: "#ff9999" },
  "red-800": { claro: "#991b1b", escuro: "#ffb3b3" },
  "fundo-red-600": { claro: "#dc2626", escuro: "#c62828" },
  "fundo-red-700": { claro: "#b91c1c", escuro: "#a31f1f" },
  "amber-50": { claro: "#fffbeb", escuro: "#2f2610" },
  "amber-100": { claro: "#fef3c7", escuro: "#453510" },
  "amber-300": { claro: "#fcd34d", escuro: "#8f6b14" },
  "amber-600": { claro: "#d97706", escuro: "#f5a524" },
  "amber-700": { claro: "#b45309", escuro: "#f7b84b" },
  "amber-800": { claro: "#92400e", escuro: "#fcd07a" },
  "amber-900": { claro: "#78350f", escuro: "#fde3a7" },
  "emerald-50": { claro: "#ecfdf5", escuro: "#12302a" },
  "emerald-100": { claro: "#d1fae5", escuro: "#164237" },
  "emerald-300": { claro: "#6ee7b7", escuro: "#1f7a5c" },
  "emerald-500": { claro: "#10b981", escuro: "#10b981" },
  "emerald-600": { claro: "#059669", escuro: "#34d399" },
  "emerald-700": { claro: "#047857", escuro: "#4ade9f" },
  "emerald-800": { claro: "#065f46", escuro: "#86efc0" },
} as const satisfies Record<string, Cor>;

export type NomeCor = keyof typeof PALETA;

/** Cor da barra do navegador/celular (theme-color): a marca no claro; no escuro, a cor dos cartões. */
export const COR_DA_BARRA: Cor = { claro: "#e8590c", escuro: PALETA.superficie.escuro };

/** "#ff8000" -> "255 128 0", formato que deixa o Tailwind aplicar opacidade (`bg-veu/40`). */
export function canais(hex: string): string {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(" ");
}

export function variaveisDoTema(tema: keyof Cor): Record<string, string> {
  return Object.fromEntries(Object.entries(PALETA).map(([nome, cor]) => [`--cor-${nome}`, canais(cor[tema])]));
}

/** Valor para o tailwind.config: aponta para a variável, então a cor muda junto com o tema. */
export function cor(nome: NomeCor): string {
  return `rgb(var(--cor-${nome}) / <alpha-value>)`;
}

/** Tons de uma família presentes na paleta: escala("red") -> { 50: …, 100: …, … }. */
export function escala(familia: string): Record<string, string> {
  const nomes = Object.keys(PALETA) as NomeCor[];
  return Object.fromEntries(nomes.filter((n) => n.startsWith(`${familia}-`)).map((n) => [n.slice(familia.length + 1), cor(n)]));
}
