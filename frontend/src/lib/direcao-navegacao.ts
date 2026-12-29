/** Para que lado a tela anda ao navegar. Módulo puro: quem anima é `transicao-tela.ts`. */
export type Direcao = "avancar" | "voltar" | "trocar";

/** Telas que são a mesma lista com outro recorte: trocar entre elas é um filtro, não uma ida nem uma volta. */
const IRMAS: ReadonlyArray<readonly string[]> = [["/produtos", "/produtos/incompletos"]];

const irmasDe = (caminho: string): readonly string[] => IRMAS.find((g) => g.includes(caminho)) ?? [caminho];

/** `mae` contém `filha` na hierarquia. O Início contém todas. */
const contem = (mae: string, filha: string): boolean => mae !== filha && (mae === "/" || filha.startsWith(`${mae}/`));

/**
 * - Histórico (voltar/avançar do navegador): vale a posição das entradas, qualquer que seja o caminho.
 * - Link ou botão: ir para uma tela que contém a atual é voltar (/produtos/1 para /produtos, qualquer uma para o
 *   Início); o resto é avançar, inclusive de um item do menu para outro.
 */
export function direcaoDaNavegacao({ de, para, historico }: {
  de: string;
  para: string;
  /** Posições no histórico quando a mudança veio do navegador; null = link, botão ou redirecionamento. */
  historico: { de: number; para: number } | null;
}): Direcao {
  if (irmasDe(de).includes(para)) return "trocar";
  if (historico && historico.de !== historico.para) return historico.para < historico.de ? "voltar" : "avancar";
  return irmasDe(para).some((mae) => contem(mae, de)) ? "voltar" : "avancar";
}

/** Voltar por um botão da tela devolve a rolagem da lista. O Início e as idas começam do topo. */
export const voltaParaLista = (de: string, para: string): boolean => para !== "/" && direcaoDaNavegacao({ de, para, historico: null }) === "voltar";
