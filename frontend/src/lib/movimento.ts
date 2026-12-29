/**
 * Durações (ms) e curvas de todas as animações, num lugar só. O Tailwind expõe como classes (`duration-rapida`,
 * `ease-suave`) e como variáveis CSS (`--dur-tela`, `--curva-suave`) usadas em globals.css.
 */
export const DURACAO = {
  /** Retorno ao toque ao soltar o dedo e fades curtos. */
  toque: 120,
  /** Mudança pequena dentro da tela: grupo do menu, indicador da aba, seta. */
  rapida: 200,
  /** Troca de tela. */
  tela: 320,
  /** Menu "Mais" abrindo. */
  menu: 320,
  /** Zoom dos popups. */
  "zoom-abrir": 620,
  "zoom-fechar": 420,
} as const;

export const CURVA = {
  /** Entra rápido e pousa devagar: o que chega. */
  suave: "cubic-bezier(0.32, 0.72, 0, 1)",
  /** Troca de tela: a maior parte do caminho acontece com a tela nova já visível, senão parece só um fade. */
  tela: "cubic-bezier(0.35, 0.05, 0.2, 1)",
  /** Acelera e freia: o que muda de lugar ou volta. */
  padrao: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

/** O aparelho pede menos movimento: nada anda nem cresce. Só no navegador. */
export const movimentoReduzido = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const emMs = (d: Readonly<Record<string, number>>, prefixo = "") => Object.fromEntries(Object.entries(d).map(([k, v]) => [`${prefixo}${k}`, `${v}ms`]));

export const duracoesTailwind = (): Record<string, string> => ({ ...emMs(DURACAO), DEFAULT: `${DURACAO.toque}ms` });
export const variaveisDeMovimento = (): Record<string, string> => ({
  ...emMs(DURACAO, "--dur-"),
  ...Object.fromEntries(Object.entries(CURVA).map(([k, v]) => [`--curva-${k}`, v])),
});
