/** Geometria pura da transição zoom (técnica FLIP): sem acesso a window/DOM, para ser testável. */
export interface Caixa { x: number; y: number; w: number; h: number }
export interface Viewport { largura: number; altura: number }
export interface RetanguloBasico { left: number; top: number; width: number; height: number }

/** Caixa final centralizada, com margem e limites máximos (quase tela cheia no celular). */
export function caixaFinal(vp: Viewport, margem: number, larguraMax: number, alturaMax: number): Caixa {
  const w = Math.max(1, Math.min(larguraMax, vp.largura - margem * 2));
  const h = Math.max(1, Math.min(alturaMax, vp.altura - margem * 2));
  return { x: (vp.largura - w) / 2, y: (vp.altura - h) / 2, w, h };
}

/** Caixa de origem da animação: o elemento clicado, ou um ponto no centro da tela quando não há. */
export function caixaDe(rect: RetanguloBasico | null, vp: Viewport): Caixa {
  if (!rect) return { x: vp.largura / 2 - 1, y: vp.altura / 2 - 1, w: 2, h: 2 };
  return { x: rect.left, y: rect.top, w: Math.max(rect.width, 1), h: Math.max(rect.height, 1) };
}

/** Transform (com transform-origin 0 0) que faz o painel final parecer ocupar a caixa de origem. */
export function transformRecolhido(de: Caixa, alvo: Caixa): string {
  return `translate(${de.x - alvo.x}px, ${de.y - alvo.y}px) scale(${de.w / alvo.w}, ${de.h / alvo.h})`;
}
