/** Grupos do menu lateral abertos/fechados pela pessoa, lembrados só neste navegador. */
export type GruposAbertos = Record<string, boolean>;
type Armazenamento = Pick<Storage, "getItem" | "setItem">;

const CHAVE = "borracharia:menu-grupos";

/** Nulo no servidor e quando o navegador bloqueia o localStorage (só acessá-lo já lança erro). */
function armazenamentoLocal(): Armazenamento | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Nunca lança: sem armazenamento, ou com conteúdo inválido, começa sem preferências. */
export function lerGrupos(armazenamento: Armazenamento | null = armazenamentoLocal()): GruposAbertos {
  try {
    const dados: unknown = JSON.parse(armazenamento?.getItem(CHAVE) ?? "{}");
    if (typeof dados !== "object" || dados === null || Array.isArray(dados)) return {};
    return Object.fromEntries(Object.entries(dados).filter((e): e is [string, boolean] => typeof e[1] === "boolean"));
  } catch {
    return {};
  }
}

/** Guarda a escolha de um grupo. Sem armazenamento, ela vale só até recarregar a página. */
export function salvarGrupo(id: string, aberto: boolean, armazenamento: Armazenamento | null = armazenamentoLocal()): void {
  try {
    armazenamento?.setItem(CHAVE, JSON.stringify({ ...lerGrupos(armazenamento), [id]: aberto }));
  } catch {
    // Cheio ou bloqueado: o menu continua funcionando, só não lembra.
  }
}
