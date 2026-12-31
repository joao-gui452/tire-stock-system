import {
  escreverMedida, juntarAmperagem, juntarViscosidade, juntarVolume, medidaDosAtributos, medidasNoTexto, trocarMedidas, virarGrauUnico, zeroPorO, type Medida,
} from "./medidas.js";
import type { AtributosProduto } from "./schemas.js";

/**
 * Busca única de produtos: a mesma regra nas telas e na API. Todas as palavras digitadas têm de estar no nome, no
 * código, nas características ou na categoria, em qualquer ordem, sem diferenciar caixa nem acento. Medida,
 * viscosidade e volume valem em qualquer escrita, inclusive pela metade, enquanto a pessoa digita.
 */

export interface ProdutoBuscavel {
  nome: string;
  codigo: string | null;
  categoria: string;
  atributos: AtributosProduto;
}

export const semAcento = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const limpar = (s: string): string =>
  semAcento(s).replace(/(\d),(?=\d)/g, "$1.").replace(/["'“”´`(),;:[\]]/g, " ").replace(/\s+/g, " ").trim();

interface Indice {
  /** Nome, código e características, mais as outras escritas do que tem mais de uma. A palavra pode estar no meio. */
  texto: string;
  /** Letra e número que o cadastro separa ("DOT 4", "MG-17"), juntos. A palavra tem de estar no começo. */
  juntos: string;
  /** Os dois acima com o O de código trocado por zero. */
  textoSemO: string;
  juntosSemO: string;
  categoria: string[];
  medidas: Medida[];
}

/** O ponto entre números fica: "1.5l" não é "15l". */
const semSinais = (palavra: string): string => palavra.replace(/[-/]|(?<!\d)\.|\.(?!\d)/g, "");
const misturada = (palavra: string): boolean => /\d/.test(palavra) && /[a-z]/.test(palavra);
const emLinha = (palavras: Iterable<string>): string => ` ${[...new Set(palavras)].join(" ")} `;
const codigosSemO = (texto: string): string => emLinha(texto.split(" ").filter(misturada).map(zeroPorO));

const juntarLetraENumero = (texto: string): string[] => [
  ...[...texto.matchAll(/(?<![\p{L}\d])(\p{L}+)[\s-](\d\S*)/gu)].flatMap((m) => [`${m[1]}${m[2]}`, semSinais(`${m[1]}${m[2]}`)]),
  ...texto.split(" ").filter((t) => misturada(t) && /[-./]/.test(t)).map(semSinais),
];

/** Uma escrita só para o que não é medida; vale para o cadastro e para o que foi digitado. */
const escritaUnica = (texto: string): string => juntarVolume(juntarAmperagem(virarGrauUnico(juntarViscosidade(texto))));

function escritasDaMedida(m: Medida): string[] {
  if (m.diametro !== null) return [m.largura.toString(), m.largura.toFixed(2)].flatMap((l) => [`${m.diametro}x${l}r${m.aro}`, `${m.diametro}x${l}-${m.aro}`]);
  const larguras = m.polegadas ? [String(m.largura), (m.largura / 100).toFixed(2)] : [String(m.largura)];
  const aro = [`r${m.aro}`, `aro${m.aro}`];
  if (m.perfil === null) return [...aro, ...larguras.flatMap((l) => [`${l}r${m.aro}`, `${l}-${m.aro}`, `${l}${m.aro}`])];
  const { largura: l, perfil: p } = m;
  return [...aro, `${l}/${p}r${m.aro}`, `${l}/${p}-${m.aro}`, `${l}/${p}/${m.aro}`, `${l}-${p}-${m.aro}`, `${l}${p}r${m.aro}`, `${l}${p}${m.aro}`];
}

function indexar(p: ProdutoBuscavel): Indice {
  const valores = Object.values(p.atributos).filter((v) => v !== null);
  // O código fica fora da leitura de medida: "2055516" pode ser só o número do fabricante.
  const descricao = [p.nome, ...valores].map((v) => limpar(String(v)));
  const dosAtributos = medidaDosAtributos(p.atributos);
  const medidas = [...(dosAtributos ? [dosAtributos] : []), ...descricao.flatMap(medidasNoTexto)];
  const { aro, amperagem, volume } = p.atributos;
  const codigo = limpar(p.codigo ?? "");
  const partes = [
    ...descricao,
    codigo,
    ...descricao.flatMap((d) => {
      const outra = escritaUnica(d);
      return outra === d ? [] : [outra];
    }),
    ...descricao.flatMap((d) => [...d.matchAll(/\baro (\d{2})/g)].map((m) => `aro${m[1]}`)),
    ...medidas.flatMap(escritasDaMedida),
    ...(aro == null ? [] : [`aro${aro}`, `r${aro}`]),
    ...(amperagem == null ? [] : [`${amperagem}a`]),
    // A característica guarda só o número; a embalagem em litros vai até 20 e em ml começa bem acima.
    ...(typeof volume === "number" ? [`${volume}${volume < 50 ? "l" : "ml"}`] : []),
  ];
  const texto = emLinha(partes);
  const juntos = emLinha([...descricao, codigo].flatMap(juntarLetraENumero));
  return { texto, juntos, textoSemO: codigosSemO([...descricao, codigo].join(" ")), juntosSemO: codigosSemO(juntos), categoria: limpar(p.categoria).split(" "), medidas };
}

/** O cadastro não muda no lugar (cada edição traz um objeto novo), então o índice vale enquanto o objeto existir. */
const indices = new WeakMap<ProdutoBuscavel, Indice>();
function indiceDe(p: ProdutoBuscavel): Indice {
  const pronto = indices.get(p);
  if (pronto) return pronto;
  const novo = indexar(p);
  indices.set(p, novo);
  return novo;
}

/** O que foi digitado cabe na medida do produto: sem perfil ("185 R14") ou com o aro pela metade (22 de 22.5). */
const cabeNaMedida = (digitada: Medida, doProduto: Medida): boolean =>
  escreverMedida(digitada) === escreverMedida(doProduto) ||
  (digitada.diametro === doProduto.diametro &&
    digitada.largura === doProduto.largura &&
    digitada.polegadas === doProduto.polegadas &&
    (digitada.perfil === null || digitada.perfil === doProduto.perfil) &&
    (digitada.aro === doProduto.aro || digitada.aro === Math.floor(doProduto.aro)));

function contem(texto: string, palavra: string): boolean {
  // "5w30" não é "15w30" nem "60a" é "160a": número seguido de letra começa no começo do número.
  if (!/^\d+[a-z]/.test(palavra)) return texto.includes(palavra);
  for (let i = texto.indexOf(palavra); i >= 0; i = texto.indexOf(palavra, i + 1)) if (!/[\d.]/.test(texto.charAt(i - 1))) return true;
  return false;
}

function temPalavra(i: Indice, palavra: string): boolean {
  if (contem(i.texto, palavra)) return true;
  if (!/[a-z]/.test(palavra)) return false;
  const junta = semSinais(palavra);
  if (misturada(palavra) && (contem(i.texto, junta) || i.juntos.includes(` ${palavra}`) || i.juntos.includes(` ${junta}`))) return true;
  // "wo" ainda não tem número, mas já pode ser o começo de "W0B123".
  if (!/[o0]/.test(palavra) || palavra.length < 2) return false;
  const [semO, juntaSemO] = [palavra, junta].map((t) => (misturada(t) ? zeroPorO(t) : t.replace(/o/g, "0")));
  return (semO !== undefined && contem(i.textoSemO, semO)) || (juntaSemO !== undefined && i.juntosSemO.includes(` ${juntaSemO}`));
}

/** Só palavra sem número vale pela categoria, para um código nunca trazer a categoria inteira. */
function daCategoria(categoria: readonly string[], palavra: string, sozinha: boolean): boolean {
  if (!/^\p{L}+$/u.test(palavra)) return false;
  if (palavra.length < 3) return !sozinha && categoria.includes(palavra);
  const singular = palavra.length > 4 ? palavra.replace(/s$/, "") : palavra;
  return categoria.some((c) => c.startsWith(palavra) || c === singular);
}

/** Prepara o que foi digitado e devolve o teste a aplicar em cada produto. */
export function criarBusca(digitado: string): (p: ProdutoBuscavel) => boolean {
  const q = limpar(digitado);
  if (q === "") return () => true;
  const medidas = medidasNoTexto(q);
  const resto = escritaUnica(trocarMedidas(q, () => " "))
    .replace(/(^|[\s\d]|\/\d{2}(?=z$))zr?(?=\d|\s|$)/g, (m, antes: string) => (m.endsWith("zr") || antes.includes("/") ? `${antes}r` : m))
    .replace(/\baro (?=\d)/g, "aro")
    .split(/\s+/)
    .filter(Boolean);
  const comSentido = resto.filter((t) => /[\p{L}\d]/u.test(t));
  const palavras = comSentido.length > 0 || medidas.length > 0 ? comSentido : resto;
  // "1757013" sozinho também pode ser um pedaço de código.
  const literal = q.includes(" ") ? null : q;
  return (p) => {
    const i = indiceDe(p);
    if (literal !== null && contem(i.texto, literal)) return true;
    return medidas.every((m) => i.medidas.some((d) => cabeNaMedida(m, d))) &&
      palavras.every((t) => temPalavra(i, t) || daCategoria(i.categoria, t, palavras.length === 1 && medidas.length === 0));
  };
}
