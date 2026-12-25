import { CLASSE_ESCURO, COR_DA_BARRA } from "./paleta";

/** Tema da tela: "automatico" segue o aparelho; os outros dois fixam a escolha do usuário. */
export const PREFERENCIAS_TEMA = ["automatico", "claro", "escuro"] as const;
export type PreferenciaTema = (typeof PREFERENCIAS_TEMA)[number];

export const CHAVE_TEMA = "borracharia:tema";
export const CONSULTA_ESCURO = "(prefers-color-scheme: dark)";
const ID_META_BARRA = "tema-barra";

export function normalizarPreferencia(valor: unknown): PreferenciaTema {
  return PREFERENCIAS_TEMA.find((p) => p === valor) ?? "automatico";
}

export function resolverEscuro(preferencia: PreferenciaTema, sistemaEscuro: boolean): boolean {
  return preferencia === "automatico" ? sistemaEscuro : preferencia === "escuro";
}

/** O acesso vem por função porque só ler `window.localStorage` já lança erro quando o navegador o bloqueia. */
type Armazem = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function lerPreferencia(armazem: Armazem): PreferenciaTema {
  try {
    return normalizarPreferencia(armazem().getItem(CHAVE_TEMA));
  } catch {
    return "automatico";
  }
}

/** Sem armazenamento a escolha vale só até recarregar; nunca derruba a tela. */
export function guardarPreferencia(armazem: Armazem, preferencia: PreferenciaTema): void {
  try {
    if (preferencia === "automatico") armazem().removeItem(CHAVE_TEMA);
    else armazem().setItem(CHAVE_TEMA, preferencia);
  } catch {
    // Navegação privada, cota cheia ou bloqueio: segue sem lembrar.
  }
}

/**
 * Pinta o documento. A barra do navegador usa uma <meta> própria, a primeira do <head> (é a que vale):
 * mexer nas que o Next renderiza causaria divergência na hidratação do React.
 */
export function aplicarTema(doc: Document, escuro: boolean): void {
  doc.documentElement.classList.toggle(CLASSE_ESCURO, escuro);
  let meta = doc.getElementById(ID_META_BARRA);
  if (!meta) {
    meta = doc.createElement("meta");
    meta.id = ID_META_BARRA;
    meta.setAttribute("name", "theme-color");
    doc.head.prepend(meta);
  }
  meta.setAttribute("content", escuro ? COR_DA_BARRA.escuro : COR_DA_BARRA.claro);
}

/**
 * Script que roda no <head> ANTES da primeira pintura (evita piscar claro). Repete em JS puro o que
 * `lerPreferencia` + `resolverEscuro` + `aplicarTema` fazem; os testes conferem que os dois concordam.
 */
export function scriptInicialTema(): string {
  const v = JSON.stringify({ chave: CHAVE_TEMA, consulta: CONSULTA_ESCURO, classe: CLASSE_ESCURO, id: ID_META_BARRA, barra: COR_DA_BARRA });
  return `(function(v){var p=null;try{p=localStorage.getItem(v.chave)}catch(e){}`
    + `var e=p==="escuro"||(p!=="claro"&&matchMedia(v.consulta).matches);`
    + `document.documentElement.classList.toggle(v.classe,e);`
    + `var m=document.createElement("meta");m.id=v.id;m.setAttribute("name","theme-color");`
    + `m.setAttribute("content",e?v.barra.escuro:v.barra.claro);document.head.prepend(m)})(${v})`;
}
