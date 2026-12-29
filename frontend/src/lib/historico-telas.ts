/**
 * Posição de cada tela no histórico e a rolagem em que ela foi deixada.
 *
 * O navegador avisa que o histórico andou (`popstate`), mas não para que lado: cada entrada leva um número no
 * próprio `history.state`. E, com a troca de tela animada, a página antiga ainda está no ar quando o navegador
 * restauraria a rolagem; por isso ela é restaurada aqui, junto com a tela nova.
 */
const CHAVE = "borracharia:posicao";
/** Áreas com rolagem própria (tabelas) que também devem voltar ao mesmo ponto. */
const SELETOR_AREAS = "[data-guarda-rolagem]";
const MAX_ENDERECOS = 50;

interface Ponto { x: number; y: number }
interface Rolagem { pagina: Ponto; areas: readonly Ponto[] }
export interface Travessia { de: number; para: number; /** O próprio navegador já animou (gesto de voltar). */ animada: boolean }

/** Posição da tela que está desenhada. No voltar/avançar, `history.state` já é o da próxima. */
let desenhada = 0;
let instalado = false;
let animadaPeloNavegador = false;
const porEntrada = new Map<number, Rolagem>();
const porEndereco = new Map<string, Rolagem>();

/** Lê a posição guardada num `history.state`; null = entrada de antes de o sistema abrir. */
export function lerPosicao(estado: unknown): number | null {
  if (typeof estado !== "object" || estado === null || !(CHAVE in estado)) return null;
  const valor = estado[CHAVE];
  return typeof valor === "number" ? valor : null;
}

export function comPosicao(estado: unknown, valor: number): Record<string, unknown> {
  return { ...(typeof estado === "object" ? estado : null), [CHAVE]: valor };
}

const endereco = (): string => window.location.pathname + window.location.search;

const posicaoAtual = (): number => lerPosicao(window.history.state) ?? desenhada;

/** Idempotente. O Next estende `history` do mesmo jeito, e as duas extensões funcionam em qualquer ordem. */
export function acompanharHistorico(): void {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  const { history } = window;
  desenhada = lerPosicao(history.state) ?? 0;
  const empilhar = history.pushState.bind(history);
  const substituir = history.replaceState.bind(history);
  history.pushState = (estado, titulo, url) => {
    // Só agora, e não ao abrir: recarregar a página continua com a rolagem do navegador. As próximas entradas herdam.
    history.scrollRestoration = "manual";
    desenhada = posicaoAtual() + 1;
    for (const p of porEntrada.keys()) if (p >= desenhada) porEntrada.delete(p);
    empilhar(comPosicao(estado, desenhada), titulo, url);
  };
  history.replaceState = (estado, titulo, url) => substituir(comPosicao(estado, posicaoAtual()), titulo, url);
  substituir(comPosicao(history.state, desenhada), "");
  window.addEventListener("popstate", (e) => { animadaPeloNavegador = e.hasUAVisualTransition === true; });
  window.addEventListener("pagehide", () => { history.scrollRestoration = "auto"; });
}

/** Ida ou volta do navegador ainda não desenhada; null = a mudança veio de link ou botão. */
export function travessiaPendente(): Travessia | null {
  const para = posicaoAtual();
  return para === desenhada ? null : { de: desenhada, para, animada: animadaPeloNavegador };
}

/** Fotografa a rolagem da tela que está saindo. `de` é a entrada dela, que pode já não ser a atual. */
export function guardarRolagem(tela: HTMLElement, de: number, enderecoDaTela: string): void {
  const rolagem: Rolagem = {
    pagina: { x: window.scrollX, y: window.scrollY },
    areas: [...tela.querySelectorAll(SELETOR_AREAS)].map((a) => ({ x: a.scrollLeft, y: a.scrollTop })),
  };
  porEntrada.set(de, rolagem);
  porEndereco.delete(enderecoDaTela);
  porEndereco.set(enderecoDaTela, rolagem);
  const [maisAntigo] = porEndereco.keys();
  if (porEndereco.size > MAX_ENDERECOS && maisAntigo !== undefined) porEndereco.delete(maisAntigo);
}

function aplicar(tela: HTMLElement, rolagem: Rolagem | undefined): void {
  window.scrollTo({ left: rolagem?.pagina.x ?? 0, top: rolagem?.pagina.y ?? 0, behavior: "instant" });
  tela.querySelectorAll(SELETOR_AREAS).forEach((a, i) => {
    const ponto = rolagem?.areas[i];
    if (ponto) a.scrollTo({ left: ponto.x, top: ponto.y, behavior: "instant" });
  });
}

/** Chamado com a tela nova já no documento e antes de ela aparecer. */
export function concluirNavegacao(tela: HTMLElement, voltouParaLista: boolean): { posicao: number; endereco: string } {
  const travessia = travessiaPendente();
  if (travessia) aplicar(tela, porEntrada.get(travessia.para));
  else if (voltouParaLista) {
    const rolagem = porEndereco.get(endereco());
    if (rolagem) aplicar(tela, rolagem);
  }
  desenhada = posicaoAtual();
  animadaPeloNavegador = false;
  return { posicao: desenhada, endereco: endereco() };
}
