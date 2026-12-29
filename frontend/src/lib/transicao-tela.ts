import type { Direcao } from "./direcao-navegacao";

/**
 * Troca de tela animada com a View Transitions API: o navegador fotografa a tela que sai, a nova entra no
 * documento, e as duas imagens deslizam por cima (estilos em globals.css). Nada é duplicado no documento.
 *
 * Só a área de conteúdo é fotografada. Menu lateral e barra inferior continuam vivos e clicáveis: as imagens são
 * recortadas para não passar por cima deles.
 */
export interface TransicaoEmCurso {
  /** Resolve quando a tela antiga já foi fotografada e a nova pode entrar. */
  fotografada: Promise<void>;
  /** A tela nova está no documento: começa a animar. `animar` falso = desistiu (voltou para a mesma tela). */
  concluir: (animar: boolean) => void;
}

/** O documento fica congelado entre a foto e a tela nova. Se ela não vier logo, a animação é dispensada. */
const ESPERA_MAX_MS = 700;

let ultima = 0;

export const temTransicaoDeTela = (): boolean => typeof document !== "undefined" && typeof document.startViewTransition === "function";

/**
 * Recorte da foto: só a área entre o menu lateral e a barra inferior. Medido a partir do canto de cima da tela, e
 * não das bordas, porque a tela nova ainda pode crescer (dados chegando) durante a animação.
 */
function recorte(tela: HTMLElement): string {
  const t = tela.getBoundingClientRect();
  const lateral = document.querySelector("[data-menu-lateral]")?.getBoundingClientRect();
  const barra = document.querySelector("[data-barra-inferior]")?.getBoundingClientRect();
  const x0 = (lateral?.right ?? 0) - t.left;
  const x1 = document.documentElement.clientWidth - t.left;
  const y0 = -t.top;
  const y1 = (barra && barra.height > 0 ? barra.top : window.innerHeight) - t.top;
  return `polygon(${x0}px ${y0}px, ${x1}px ${y0}px, ${x1}px ${y1}px, ${x0}px ${y1}px)`;
}

/**
 * Enquanto as fotos deslizam, o navegador não entrega toques ao conteúdo que está por baixo delas. Quem toca não
 * espera: a animação termina na hora e o clique vai para o que está sob o dedo.
 */
function atenderToques(tela: HTMLElement, transicao: ViewTransition): () => void {
  const repassar = (e: MouseEvent) => {
    if (!(e.target instanceof Node) || e.target === tela || !e.target.contains(tela)) return; // chegou ao destino certo
    const alvo = document.elementFromPoint(e.clientX, e.clientY);
    if (!alvo || !tela.contains(alvo)) return;
    e.stopPropagation();
    alvo.dispatchEvent(new MouseEvent("click", e));
  };
  const aoApontar = () => {
    transicao.skipTransition();
    document.addEventListener("click", repassar, { capture: true, once: true });
  };
  document.addEventListener("pointerdown", aoApontar, { capture: true, once: true });
  return () => document.removeEventListener("pointerdown", aoApontar, true);
}

export function iniciarTransicao(tela: HTMLElement, direcao: Direcao): TransicaoEmCurso {
  const vez = ++ultima;
  const raiz = document.documentElement;
  // Popup aberto que navega: some depressa junto com a tela que sai, em vez de sumir de repente.
  const camada = [...document.querySelectorAll<HTMLElement>("[data-camada]")].at(-1);
  raiz.dataset.transicao = direcao;
  raiz.style.setProperty("--recorte-saindo", recorte(tela));
  tela.style.viewTransitionName = "tela-saindo";
  if (camada) camada.style.viewTransitionName = "camada-saindo";

  let fotografou = () => {};
  const fotografada = new Promise<void>((r) => { fotografou = r; });
  let liberar = () => {};
  const telaNova = new Promise<void>((r) => { liberar = r; });
  let pararDeAtender = () => {};
  let espera: ReturnType<typeof setTimeout> | undefined;

  const transicao = document.startViewTransition(() => {
    espera = setTimeout(() => { transicao.skipTransition(); liberar(); }, ESPERA_MAX_MS);
    fotografou();
    return telaNova;
  });
  // `ready` é rejeitada quando a animação é dispensada (aba escondida, outra navegação em cima): não é erro.
  transicao.ready.catch(() => {});
  void transicao.finished.finally(() => {
    clearTimeout(espera);
    pararDeAtender();
    if (vez !== ultima) return; // outra troca já assumiu os nomes
    delete raiz.dataset.transicao;
    raiz.style.removeProperty("--recorte-saindo");
    raiz.style.removeProperty("--recorte-entrando");
    tela.style.viewTransitionName = "";
  });

  return {
    fotografada,
    concluir: (animar) => {
      clearTimeout(espera);
      raiz.style.setProperty("--recorte-entrando", recorte(tela));
      tela.style.viewTransitionName = "tela-entrando";
      if (animar) pararDeAtender = atenderToques(tela, transicao);
      else transicao.skipTransition();
      liberar();
    },
  };
}
