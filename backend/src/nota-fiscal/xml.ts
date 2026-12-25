import sax from "sax";
import { ErroRegraNegocio } from "../lib/erros.js";

/** Elemento do XML já lido (só os do namespace pedido). */
export interface Elemento {
  nome: string;
  atributos: Record<string, string>;
  filhos: Elemento[];
  texto: string;
}

const PROFUNDIDADE_MAXIMA = 30;
/** Folga larga sobre a maior nota possível (990 itens com cerca de 100 campos). Cada elemento tem até duas marcas "<". */
const MARCAS_MAXIMAS = 300_000;

/** Conta ocorrências sem criar uma lista delas e para assim que passa do limite. */
export function passaDoLimite(texto: string, marca: RegExp, limite: number): boolean {
  const re = new RegExp(marca.source, "g");
  let n = 0;
  while (re.exec(texto)) if (++n > limite) return true;
  return false;
}
// Caracteres de controle proibidos no XML 1.0. O parser aceita "&#0;", e o Postgres não guarda NUL.
const CONTROLE_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

const malformado = (): ErroRegraNegocio =>
  new ErroRegraNegocio("Não consegui ler este arquivo: o XML está incompleto ou foi alterado. Peça ao fornecedor o XML original da nota.");

/**
 * Lê um XML NÃO confiável. Qualquer DOCTYPE é recusado, então não existe entidade externa nem expansão de
 * entidades: só valem as cinco do próprio XML e as numéricas. Elementos de outro namespace (assinatura
 * digital) são pulados. O conteúdo nunca aparece na mensagem de erro.
 */
export function lerXml(xml: string, namespace: string): Elemento {
  const texto = xml.replace(/^\uFEFF/, "").trimStart();
  // Antes de montar a árvore: um arquivo pequeno com centenas de milhares de marcas gastaria muita memória.
  if (CONTROLE_RE.test(texto) || passaDoLimite(texto, /</, MARCAS_MAXIMAS)) throw malformado();

  const parser = sax.parser(true, { xmlns: true, strictEntities: true });
  const pilha: Elemento[] = [];
  let raiz: Elemento | null = null;
  let profundidade = 0;
  /** Profundidade em que começou um trecho de outro namespace; 0 = fora dele. */
  let pulandoDesde = 0;

  parser.onerror = () => { throw malformado(); };
  parser.ondoctype = () => { throw new ErroRegraNegocio("Este arquivo tem uma declaração (DOCTYPE) que não existe em nota fiscal. Por segurança, ele foi recusado."); };
  parser.onopentag = (tag) => {
    profundidade++;
    if (profundidade > PROFUNDIDADE_MAXIMA) throw malformado();
    if (pulandoDesde > 0) return;
    const { uri, local } = tag;
    if (uri !== namespace) {
      if (profundidade === 1) throw new ErroRegraNegocio("Este arquivo não é o XML de uma nota fiscal (NF-e).");
      pulandoDesde = profundidade;
      return;
    }
    const atributos = Object.fromEntries(Object.values((tag).attributes).map((a) => [a.name, a.value]));
    const elemento: Elemento = { nome: local, atributos, filhos: [], texto: "" };
    const pai = pilha.at(-1);
    if (pai) pai.filhos.push(elemento);
    else raiz = elemento;
    pilha.push(elemento);
  };
  parser.onclosetag = () => {
    if (pulandoDesde === 0) pilha.pop();
    else if (pulandoDesde === profundidade) pulandoDesde = 0;
    profundidade--;
  };
  const acumular = (t: string): void => {
    const atual = pilha.at(-1);
    if (pulandoDesde > 0 || !atual) return;
    if (CONTROLE_RE.test(t)) throw malformado();
    atual.texto += t;
  };
  parser.ontext = acumular;
  parser.oncdata = acumular;

  parser.write(texto).close();
  if (!raiz) throw malformado();
  return raiz;
}

export const filho = (e: Elemento | undefined, nome: string): Elemento | undefined => e?.filhos.find((f) => f.nome === nome);
export const filhos = (e: Elemento | undefined, nome: string): Elemento[] => e?.filhos.filter((f) => f.nome === nome) ?? [];
/** Texto de um filho direto; undefined quando não existe ou está vazio. */
export const valor = (e: Elemento | undefined, nome: string): string | undefined => filho(e, nome)?.texto.trim() || undefined;
