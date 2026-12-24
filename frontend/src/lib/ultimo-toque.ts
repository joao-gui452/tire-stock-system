/**
 * Rastreador leve do último elemento clicado/tocado. Permite que popups abertos por estado (sem
 * receber o evento) animem a partir de onde o usuário tocou. Só roda no navegador.
 */
const SELETOR_ALVO = "button, a, [role='button'], summary";
const VALIDADE_MS = 2000;

interface Toque { el: Element; em: number }
let ultimo: Toque | null = null;
let iniciado = false;

function registrar(e: Event) {
  if (!(e.target instanceof Element)) return;
  const el = e.target.closest(SELETOR_ALVO);
  if (el) ultimo = { el, em: Date.now() };
}

/** Idempotente e seguro no servidor (não faz nada sem window). */
export function iniciarRastreioToque(): void {
  if (iniciado || typeof window === "undefined") return;
  iniciado = true;
  // pointerdown cobre toque/mouse; click cobre ativação por teclado (Enter/Espaço).
  window.addEventListener("pointerdown", registrar, true);
  window.addEventListener("click", registrar, true);
}

/** Retângulo do último alvo tocado há pouco; null se expirou, sumiu da página ou não tem tamanho. */
export function origemDoUltimoToque(): DOMRect | null {
  if (!ultimo || !ultimo.el.isConnected || Date.now() - ultimo.em > VALIDADE_MS) return null;
  const r = ultimo.el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}
