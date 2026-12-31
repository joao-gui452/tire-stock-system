import { escreverMedida, juntarAmperagem, juntarViscosidade, medidaDosAtributos, medidasNoTexto, trocarMedidas, virarGrauUnico, type Medida } from "./medidas.js";
import type { AtributosProduto } from "./schemas.js";

/**
 * Busca única de produtos: a mesma regra nas telas e na API. Todas as palavras digitadas têm de estar no nome, no
 * código ou nas características, em qualquer ordem, sem diferenciar caixa nem acento. Medida e viscosidade valem em
 * qualquer escrita, inclusive pela metade, enquanto a pessoa digita.
 */

export interface ProdutoBuscavel {
  nome: string;
  codigo: string | null;
  atributos: AtributosProduto;
}

export const semAcento = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const limpar = (s: string): string =>
  semAcento(s).replace(/(\d),(?=\d)/g, "$1.").replace(/["'“”´`(),;:[\]]/g, " ").replace(/\s+/g, " ").trim();

interface Indice {
  /** Nome, código e características, mais as outras escritas do que tem mais de uma. */
  texto: string;
  medidas: Medida[];
}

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
  const { aro, amperagem } = p.atributos;
  const partes = [
    ...descricao,
    limpar(p.codigo ?? ""),
    ...descricao.flatMap((d) => {
      const outra = juntarAmperagem(virarGrauUnico(juntarViscosidade(d)));
      return outra === d ? [] : [outra];
    }),
    ...descricao.flatMap((d) => [...d.matchAll(/\baro (\d{2})/g)].map((m) => `aro${m[1]}`)),
    ...medidas.flatMap(escritasDaMedida),
    ...(aro == null ? [] : [`aro${aro}`, `r${aro}`]),
    ...(amperagem == null ? [] : [`${amperagem}a`]),
  ];
  return { texto: ` ${[...new Set(partes)].join(" ")} `, medidas };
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

/** Prepara o que foi digitado e devolve o teste a aplicar em cada produto. */
export function criarBusca(digitado: string): (p: ProdutoBuscavel) => boolean {
  const q = limpar(digitado);
  if (q === "") return () => true;
  const medidas = medidasNoTexto(q);
  const resto = juntarAmperagem(virarGrauUnico(juntarViscosidade(trocarMedidas(q, () => " "))))
    .replace(/(^|[\s\d]|\/\d{2}(?=z$))zr?(?=\d|\s|$)/g, (m, antes: string) => (m.endsWith("zr") || antes.includes("/") ? `${antes}r` : m))
    .replace(/\baro (?=\d)/g, "aro")
    .split(/\s+/)
    .filter(Boolean);
  const comSentido = resto.filter((t) => /[\p{L}\d]/u.test(t));
  const palavras = comSentido.length > 0 || medidas.length > 0 ? comSentido : resto;
  // "1757013" sozinho também pode ser um pedaço de código.
  const literal = q.includes(" ") ? null : q;
  return (p) => {
    const { texto, medidas: doProduto } = indiceDe(p);
    if (literal !== null && contem(texto, literal)) return true;
    return medidas.every((m) => doProduto.some((d) => cabeNaMedida(m, d))) && palavras.every((t) => contem(texto, t));
  };
}
