import {
  escreverMedida, juntarAmperagem, juntarDot, juntarViscosidade, juntarVolume, medidaDosAtributos, semAcento, trocarMedidas, virarGrauUnico, zeroPorO,
  type AtributosProduto, type CandidatoProduto, type Medida, type StatusLinhaCompra,
} from "@borracharia/shared";

/**
 * Casamento PURO entre o termo de uma linha e o cadastro de produtos.
 * Score = 0.75 × cobertura (quanto do que foi digitado existe no produto)
 *       + 0.25 × precisão (quanto do nome do produto foi mencionado).
 * Medida, viscosidade e amperagem são comparadas na escrita única do shared, a mesma da busca. As
 * características completam o que o nome não diz. A nota fiscal usa as mesmas palavras e a mesma pontuação.
 */

export interface ProdutoParaCasar {
  id: string;
  nome: string;
  codigo: string | null;
  atributos: AtributosProduto;
  saldo: number;
  custo: number | null;
}

export interface ResultadoCasamento {
  status: StatusLinhaCompra;
  melhor: CandidatoProduto | null;
  alternativas: CandidatoProduto[];
}

const STOPWORDS = new Set(["de", "da", "do", "das", "dos", "para", "pra", "com", "e", "o", "a", "un", "und", "unid"]);
/** Palavras genéricas: pesam pouco para não decidir o casamento sozinhas. */
const PESO_GENERICO: Record<string, number> = { pneu: 0.3, novo: 0.3 };
const SINONIMOS: Record<string, string> = { remoldado: "remold", recapado: "remold", recap: "remold", camara: "camara" };

const LIMIAR_RESOLVIDA = 0.85;
const MARGEM_RESOLVIDA = 0.05;
const LIMIAR_AMBIGUA = 0.5;
const LIMIAR_ALTERNATIVA = 0.3;
const MAX_ALTERNATIVAS = 4;

/** Medida vira uma palavra só, que não se confunde com outro número. */
const palavraDaMedida = (m: Medida): string => `medida${escreverMedida(m).replace(/[^\dR]/gi, "").toLowerCase()}`;

export function normalizar(s: string): string {
  return semAcento(juntarDot(juntarVolume(juntarAmperagem(virarGrauUnico(juntarViscosidade(trocarMedidas(s, (m) => ` ${palavraDaMedida(m)} `)))))))
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map(zeroPorO)
    .join(" ");
}

function singular(t: string): string {
  return t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
}

export function tokens(s: string): string[] {
  return normalizar(s)
    .split(" ")
    .filter((t) => t.length > 0 && !STOPWORDS.has(t))
    .map((t) => SINONIMOS[singular(t)] ?? singular(t));
}

/** Palavras do produto: as do nome e, das características, a medida, a viscosidade e a amperagem que o nome não traz. */
export function tokensDoProduto(p: { nome: string; atributos: AtributosProduto }): string[] {
  const doNome = tokens(p.nome);
  const medida = medidaDosAtributos(p.atributos);
  const { viscosidade, amperagem } = p.atributos;
  const extras = [
    ...(medida ? [palavraDaMedida(medida)] : []),
    ...(typeof viscosidade === "string" ? tokens(viscosidade).filter(ehViscosidade) : []),
    ...(typeof amperagem === "number" ? [`${amperagem}a`] : []),
  ];
  return [...doNome, ...extras.filter((t) => !doNome.includes(t))];
}

const peso = (t: string): number => PESO_GENERICO[t] ?? 1;
const ehMedida = (t: string): boolean => /^medida\d/.test(t);
const ehViscosidade = (t: string): boolean => /^\d{1,2}w(\d{2,3})?$/.test(t);
const somenteLetras = (t: string): boolean => /^[a-z]+$/.test(t);

function distanciaAte1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restoA = a.slice(i);
  const restoB = b.slice(i);
  return restoA.slice(1) === restoB.slice(1) || restoA.slice(1) === restoB || restoA === restoB.slice(1);
}

/** O que o item é. A primeira palavra destas no texto manda: "filtro de óleo" é filtro, "óleo" é óleo. */
const TIPOS = ["pneu", "camara", "bateria", "oleo", "filtro", "roda"];
/** Parecidas com outra palavra, mas não são erro de digitação ("óleo litro" não é filtro). */
const NAO_E_ERRO = new Set(["litro"]);
const pareceCom = (a: string, b: string): boolean => a === b || (a.length >= 5 && b.length >= 5 && !NAO_E_ERRO.has(a) && !NAO_E_ERRO.has(b) && distanciaAte1(a, b));

function tipoDoItem(ts: readonly string[]): string | null {
  for (const t of ts) {
    const tipo = TIPOS.find((x) => pareceCom(t, x));
    if (tipo) return tipo;
  }
  return null;
}

/** Os dois dizem o que são e não são a mesma coisa. Óleo também nunca casa com nome que fale em filtro. */
function tipoConflita(termo: readonly string[], produto: readonly string[]): boolean {
  const [a, b] = [tipoDoItem(termo), tipoDoItem(produto)];
  if (a === null || b === null) return false;
  return a !== b || (a === "oleo" && produto.includes("filtro") !== termo.includes("filtro"));
}

/** Crédito de um token digitado contra o conjunto de tokens do produto (0, 0.7, 0.8 ou 1). */
function credito(t: string, doProduto: string[]): number {
  if (doProduto.includes(t)) return 1;
  if (t.length >= 4 && somenteLetras(t) && !NAO_E_ERRO.has(t) && doProduto.some((p) => somenteLetras(p) && !NAO_E_ERRO.has(p) && distanciaAte1(t, p))) return 0.8;
  if (t.length >= 3 && somenteLetras(t) && doProduto.some((p) => somenteLetras(p) && p.startsWith(t))) return 0.7;
  return 0;
}

export function pontuar(tokensTermo: string[], tokensProduto: string[], igualExato: boolean): number {
  if (igualExato) return 1;
  if (tokensTermo.length === 0 || tokensProduto.length === 0 || tipoConflita(tokensTermo, tokensProduto)) return 0;
  const somaTermo = tokensTermo.reduce((s, t) => s + peso(t), 0);
  const cobertura = tokensTermo.reduce((s, t) => s + peso(t) * credito(t, tokensProduto), 0) / somaTermo;
  const somaProduto = tokensProduto.reduce((s, t) => s + peso(t), 0);
  const mencionados = tokensProduto.reduce((s, p) => s + (tokensTermo.some((t) => credito(t, [p]) > 0) ? peso(p) : 0), 0);
  let score = 0.75 * cobertura + 0.25 * (mencionados / somaProduto);
  // Medida ou viscosidade pedida que o produto não tem: outro item, por mais que o resto pareça.
  for (const decisiva of [ehMedida, ehViscosidade]) {
    const pedidas = tokensTermo.filter(decisiva);
    if (pedidas.length > 0 && !pedidas.some((t) => tokensProduto.includes(t))) score *= 0.5;
  }
  return Math.min(1, Math.round(score * 1000) / 1000);
}

/** Normaliza o cadastro uma vez só para casar todas as linhas da lista. */
export const prepararProdutos = (produtos: readonly ProdutoParaCasar[]) =>
  produtos.map((p) => ({ p, nome: normalizar(p.nome), codigo: p.codigo === null ? null : normalizar(p.codigo), tokens: tokensDoProduto(p) }));

export function casar(termo: string, produtos: ReturnType<typeof prepararProdutos>): ResultadoCasamento {
  const tTermo = tokens(termo);
  const normalizadoTermo = normalizar(termo);
  if (tTermo.length === 0) return { status: "NAO_ENCONTRADA", melhor: null, alternativas: [] };

  const pontuados: CandidatoProduto[] = produtos
    .map(({ p, nome, codigo, tokens: doProduto }) => ({
      produtoId: p.id,
      nome: p.nome,
      score: pontuar(tTermo, doProduto, nome === normalizadoTermo || codigo === normalizadoTermo),
      saldo: p.saldo,
      custo: p.custo,
    }))
    .filter((c) => c.score >= LIMIAR_ALTERNATIVA)
    .sort((a, b) => b.score - a.score || a.nome.localeCompare(b.nome, "pt-BR"));

  const [primeiro, segundo] = pontuados;
  if (!primeiro || primeiro.score < LIMIAR_AMBIGUA) {
    return { status: "NAO_ENCONTRADA", melhor: null, alternativas: pontuados.slice(0, MAX_ALTERNATIVAS) };
  }
  const resolvida = primeiro.score >= LIMIAR_RESOLVIDA && (!segundo || primeiro.score - segundo.score >= MARGEM_RESOLVIDA);
  return {
    status: resolvida ? "RESOLVIDA" : "AMBIGUA",
    melhor: primeiro,
    alternativas: pontuados.slice(1, 1 + MAX_ALTERNATIVAS),
  };
}
