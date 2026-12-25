import { quantidadeEmEstoque, type AtributosProduto, type CandidatoProduto, type Categoria, type MetodoCasamento } from "@borracharia/shared";
import { extrairAtributos } from "../categorias/extrair-atributos.js";
import { normalizar, pontuar, tokens } from "../services/compras.casamento.js";
import { canonizarMedidas } from "../services/compras.parser.js";
import type { ItemLido } from "./nfe.js";

/** Casamento PURO entre itens da nota e o cadastro. */

export interface ProdutoCadastro {
  id: string;
  nome: string;
  codigo: string | null;
  ean: string | null;
  saldo: number;
  custo: number | null;
  atributos: AtributosProduto;
}
export interface Apelido {
  produtoId: string;
  fator: number;
  unidade: string;
  descricao: string;
}
export type ItemParaCasar = Pick<ItemLido, "codigoFornecedor" | "ean" | "eanTributavel" | "descricao" | "unidade" | "unidadeTributavel" | "quantidade" | "quantidadeTributavel">;

export interface FatorSugerido { fator: number; conferido: boolean }
export interface Casado extends FatorSugerido { produtoId: string; metodo: Exclude<MetodoCasamento, "MANUAL"> }

const MAX_SUGESTOES = 5;
const SCORE_MINIMO = 0.3;

// ─── Medida de pneu ────────────────────────────────────────────────────
const n = (s: string | undefined): number => Number((s ?? "").replace(",", "."));

/**
 * Medida em forma única, para comparar escritas diferentes: "175/70R13", "175/70 R 13" e "1757013" são
 * iguais; moto ("90/90-18"), caminhão ("295/80R22.5", "10.00R20"), utilitário ("185R14") e 4x4
 * ("31x10.50R15") também. null = não achei medida.
 */
export function medidaDePneu(texto: string): string | null {
  const flutuacao = /(?<!\d)(\d{2})\s*x\s*(\d{1,2}[.,]\d{1,2})\s*-?\s*(?:Z?R|-)?\s*(\d{2})(?!\d)/i.exec(texto);
  if (flutuacao) return `${n(flutuacao[1])}x${n(flutuacao[2])}R${n(flutuacao[3])}`;
  const metrica = /(?<!\d)(\d{2,3})\s*\/\s*(\d{2,3})\s*(?:-|Z?R|B)?\s*(\d{2}(?:[.,]5)?)(?!\d)/i.exec(texto);
  if (metrica && n(metrica[1]) >= 50 && n(metrica[2]) >= 20 && n(metrica[2]) <= 100 && n(metrica[3]) >= 8 && n(metrica[3]) <= 25) {
    return `${n(metrica[1])}/${n(metrica[2])}R${n(metrica[3])}`;
  }
  const polegada = /(?<!\d)(\d{1,2})[.,](\d{2})\s*(?:-|R|x)\s*(\d{2}(?:[.,]5)?)(?!\d)/i.exec(texto);
  if (polegada) return `${n(`${polegada[1]}${polegada[2]}`)}R${n(polegada[3])}`;
  const semPerfil = /(?<!\d)(\d{3,4})\s*R\s*(\d{2}(?:[.,]5)?)(?!\d)/i.exec(texto);
  if (semPerfil) return `${n(semPerfil[1])}R${n(semPerfil[2])}`;
  const compacta = /(?<!\d)(\d{3})(\d{2})(\d{2})(?!\d)/.exec(canonizarMedidas(texto));
  // Só vale se canonizarMedidas reconhece como medida (um código qualquer de 7 dígitos não vale).
  if (compacta && canonizarMedidas(`${compacta[1]}/${compacta[2]}R${compacta[3]}`) === compacta[0]) return `${n(compacta[1])}/${n(compacta[2])}R${n(compacta[3])}`;
  return null;
}

export function medidaDoProduto(p: Pick<ProdutoCadastro, "nome" | "atributos">): string | null {
  const { largura, perfil, aro } = p.atributos;
  if (largura != null && aro != null) return perfil != null ? `${largura}/${perfil}R${aro}` : `${largura}R${aro}`;
  return medidaDePneu(p.nome);
}

/** As duas medidas são conhecidas e diferentes: nunca é o mesmo pneu. */
export const medidaConflita = (descricao: string, p: Pick<ProdutoCadastro, "nome" | "atributos">): boolean => {
  const doItem = medidaDePneu(descricao);
  const doProduto = medidaDoProduto(p);
  return doItem !== null && doProduto !== null && doItem !== doProduto;
};

// ─── Fator de conversão ────────────────────────────────────────────────
const UNIDADES_AVULSAS = new Set(["UN", "UND", "UNI", "UNID", "UNIDAD", "PC", "PCA", "PCS", "PEC", "PECA", "PÇ", "PÇA", "PEÇA", "PN", "PNEU"]);
const ehAvulsa = (u: string): boolean => UNIDADES_AVULSAS.has(u.toUpperCase());

/** "CX C/12", "CX12", "12X1L": quantas unidades a descrição diz que vêm na embalagem. */
function embalagemNaDescricao(descricao: string): number | null {
  const m =
    /(?:^|\s)C\s?\/\s?(\d{1,4})(?!\d|[.,]\d)/i.exec(descricao) ??
    /(?:^|\s)(?:CX|CAIXA|PCT|FD|FARDO)\s?(\d{1,4})(?!\d|[.,]\d)/i.exec(descricao) ??
    /(?:^|\s)(\d{1,3})\s?X\s?\d+(?:[.,]\d+)?\s?(?:L|LT|ML|LITROS?)\b/i.exec(descricao);
  const q = Number(m?.[1] ?? 0);
  return q > 1 ? q : null;
}

/** Só dispensa a conferência quando a nota já vende por unidade e a descrição não fala em embalagem. */
export function sugerirFator(i: Omit<ItemParaCasar, "codigoFornecedor">): FatorSugerido {
  const embalagem = embalagemNaDescricao(i.descricao);
  if (ehAvulsa(i.unidade) && embalagem === null) return { fator: 1, conferido: true };
  // A própria nota diz quantas unidades tributáveis há em cada unidade vendida.
  if (ehAvulsa(i.unidadeTributavel) && i.quantidadeTributavel > i.quantidade && i.quantidadeTributavel % i.quantidade === 0) {
    return { fator: i.quantidadeTributavel / i.quantidade, conferido: false };
  }
  return { fator: embalagem ?? 1, conferido: false };
}

/** Palavras para comparar nomes, com amperagem e viscosidade escritas de um jeito só ("60AH" = "60A", "5W-30" = "5W30"). */
const palavras = (s: string): string[] => tokens(s.replace(/(?<!\d)(\d{2,3})\s?AH?\b/gi, "$1a").replace(/(?<!\d)(\d{1,2})\s?W\s?-?\s?(\d{2})(?!\d)/gi, "$1w$2"));

// ─── Produto ───────────────────────────────────────────────────────────
/**
 * Decide sozinho só com sinal forte: apelido do fornecedor, código de barras ou código interno. Medida de
 * pneu diferente derruba qualquer um deles. O código interno pode coincidir por acaso com o do fornecedor,
 * então precisa de alguma semelhança no nome.
 */
export function casarItem(i: ItemParaCasar, produtos: readonly ProdutoCadastro[], apelidos: ReadonlyMap<string, Apelido>): Casado | null {
  const serve = (p: ProdutoCadastro | undefined): p is ProdutoCadastro => p !== undefined && !medidaConflita(i.descricao, p);
  const fator = sugerirFator(i);

  const apelido = apelidos.get(i.codigoFornecedor);
  const porApelido = apelido && produtos.find((p) => p.id === apelido.produtoId);
  if (apelido && serve(porApelido)) {
    // Mesmo código vendido em outra unidade (antes UN, agora CX): o fator aprendido não vale.
    const f = apelido.unidade === i.unidade ? { fator: apelido.fator, conferido: true } : { ...fator, conferido: false };
    return { produtoId: porApelido.id, metodo: "APELIDO", ...f };
  }
  const porEan = i.ean === null ? undefined : produtos.find((p) => p.ean === i.ean);
  if (serve(porEan)) return { produtoId: porEan.id, metodo: "EAN", ...fator };
  const porEanTrib = i.eanTributavel === null ? undefined : produtos.find((p) => p.ean === i.eanTributavel);
  if (serve(porEanTrib)) return { produtoId: porEanTrib.id, metodo: "EAN", ...fator };

  const porCodigo = produtos.find((p) => p.codigo !== null && p.codigo === i.codigoFornecedor);
  if (serve(porCodigo) && pontuar(palavras(i.descricao), palavras(porCodigo.nome), false) >= SCORE_MINIMO) return { produtoId: porCodigo.id, metodo: "CODIGO", ...fator };
  return null;
}

/** Produtos parecidos, do melhor para o pior. Mesma medida de pneu vem primeiro; medida diferente nunca aparece. */
export function sugerirProdutos(descricao: string, produtos: readonly ProdutoCadastro[]): CandidatoProduto[] {
  const medida = medidaDePneu(descricao);
  const doItem = palavras(descricao);
  const normalizado = normalizar(descricao);
  return produtos
    .filter((p) => !medidaConflita(descricao, p))
    .map((p) => ({ p, mesmaMedida: medida !== null && medidaDoProduto(p) === medida, score: pontuar(doItem, palavras(p.nome), normalizar(p.nome) === normalizado) }))
    .filter((c) => c.mesmaMedida || c.score >= SCORE_MINIMO)
    .sort((a, b) => Number(b.mesmaMedida) - Number(a.mesmaMedida) || b.score - a.score || a.p.nome.localeCompare(b.p.nome, "pt-BR"))
    .slice(0, MAX_SUGESTOES)
    .map(({ p, score }) => ({ produtoId: p.id, nome: p.nome, score, saldo: p.saldo, custo: p.custo }));
}

/** O fornecedor reaproveitou o código para outra coisa? Menos da metade das palavras em comum. */
export function descricaoMudou(antes: string, agora: string): boolean {
  if (medidaDePneu(antes) !== medidaDePneu(agora)) return true;
  const a = new Set(palavras(antes));
  const b = new Set(palavras(agora));
  const comuns = [...a].filter((t) => b.has(t)).length;
  return comuns < Math.min(a.size, b.size) / 2;
}

/** Qual código de barras identifica UMA unidade do estoque (para aprender no cadastro). */
export function eanDaUnidade(i: { ean: string | null; eanTributavel: string | null; quantidade: number; quantidadeTributavel: number }, fator: number): string | null {
  if (fator === 1) return i.ean;
  return quantidadeEmEstoque(i.quantidade, fator) === i.quantidadeTributavel ? i.eanTributavel : null;
}

// ─── Produto novo ──────────────────────────────────────────────────────
const CATEGORIA_POR_NCM: ReadonlyArray<readonly [string, string]> = [
  ["4011", "Pneu"], ["4012", "Pneu remold"], ["4013", "Câmara de ar"], ["8507", "Bateria"], ["2710", "Óleo"], ["3403", "Óleo"], ["870870", "Roda"],
];

/** "PNEU 175/70R13 82T TOURING" vira "Pneu 175/70R13 82T Touring": palavras com número ficam como estão. */
const nomeLegivel = (s: string): string =>
  s.split(" ").map((t) => (/^\p{L}{3,}$/u.test(t) ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t)).join(" ");

export function sugerirNovo(i: { descricao: string; ncm: string }, categorias: readonly Categoria[]): { nome: string; categoria: string | null; atributos: AtributosProduto; unidade: "un" } {
  const nome = nomeLegivel(i.descricao).slice(0, 120);
  const padrao = CATEGORIA_POR_NCM.find(([ncm]) => i.ncm.startsWith(ncm))?.[1];
  const categoria = categorias.find((c) => c.ativa && c.nome === padrao);
  if (!categoria) return { nome, categoria: null, atributos: {}, unidade: "un" };
  const visiveis = new Map(categoria.atributos.filter((a) => a.ativo).map((a) => [a.chave, a]));
  const atributos = Object.fromEntries(
    Object.entries(extrairAtributos(categoria.nome, nome)).filter(([chave, v]) => {
      const def = visiveis.get(chave);
      // "BATERIA 60AH…": a palavra depois de "Bateria" não é marca se tiver número.
      if (!def || (chave === "marca" && /\d/.test(String(v)))) return false;
      return def.tipo === "numero" ? typeof v === "number" : def.tipo !== "lista" || (def.opcoes ?? []).includes(String(v));
    }),
  );
  return { nome, categoria: categoria.nome, atributos, unidade: "un" };
}
