import type { Categoria } from "@borracharia/shared";
import { chaveNome } from "../importacao/normalizar.js";

/**
 * Atributos lidos do NOME do produto. Só entra o que está escrito com clareza: se falta, ou se o nome diz duas
 * coisas diferentes, o atributo fica vazio para a pessoa preencher. Nunca adivinha.
 */
export type Atributos = Record<string, string | number>;

/** O único valor que `re` acha no texto; null se não achar nenhum ou achar valores diferentes. */
function unico<T extends string | number>(texto: string, re: RegExp, ler: (m: RegExpMatchArray) => T | null): T | null {
  const achados = new Set([...texto.matchAll(re)].map(ler).filter((v) => v !== null));
  const [valor] = achados;
  return achados.size === 1 && valor !== undefined ? valor : null;
}

/** Só as chaves que têm valor. */
const comValor = (atributos: Record<string, string | number | null>): Atributos =>
  Object.fromEntries(Object.entries(atributos).flatMap(([k, v]) => (v === null ? [] : [[k, v]])));

// ─── Pneu ──────────────────────────────────────────────────────────────

/** Medida de pneu: 175/70 R13 = largura 175 mm, perfil 70 %, aro 13". */
export interface Medida {
  largura: number;
  perfil: number | null;
  aro: number;
}

const MEDIDAS: readonly RegExp[] = [
  /(?<!\d)(\d{3})\s*\/\s*(\d{2})\s*R\s*(\d{2})(?!\d)/gi, // 175/70 R13
  /(?<!\d)(\d{3})(\d{2})\s*R\s*(\d{2})(?!\d)/gi, // 20570r15
  /\b(\d{3})(\d{2})(\d{2})\b/g, // 1757013
  /(?<!\d)(\d{3})()\s*R\s*(\d{2})(?!\d)/gi, // 185 R14, sem perfil
];
/** Sem a barra, 7 dígitos podem ser só um código: a medida precisa existir (largura terminada em 5, perfil de 5 em 5). */
const pareceMedida = (m: Medida): boolean =>
  m.largura >= 105 && m.largura <= 395 && m.largura % 10 === 5 && (m.perfil === null || (m.perfil >= 25 && m.perfil % 5 === 0)) && m.aro >= 10 && m.aro <= 24;
/** "205/45 e 205/40 R17", "R13/14": há uma segunda medida pela metade. */
const PARES = /(?<!\d)(\d{3})\s*\/\s*(\d{2})(?!\d)/g;
const DOIS_AROS = /R\s*\d{2}\s*(?:\/|ou\b|e\b)\s*R?\s*\d{2}(?!\d)/i;

/**
 * Lê a medida do nome. Aceita "1757013" (formato da planilha), "20570r15", "175/70 R13" e "185R14".
 * Devolve null se o nome não parece um pneu com medida (ex.: "Aro 15 liga") ou se traz mais de uma.
 */
export function extrairMedida(nome: string): Medida | null {
  const achadas = new Map<string, Medida>();
  for (const re of MEDIDAS) {
    for (const m of nome.matchAll(re)) {
      const medida = { largura: Number(m[1]), perfil: m[2] ? Number(m[2]) : null, aro: Number(m[3]) };
      if (m[0].includes("/") || pareceMedida(medida)) achadas.set(JSON.stringify(medida), medida);
    }
  }
  const [medida] = achadas.values();
  if (!medida || achadas.size > 1 || DOIS_AROS.test(nome)) return null;
  const outroPar = [...nome.matchAll(PARES)].some((m) => Number(m[1]) !== medida.largura || Number(m[2]) !== medida.perfil);
  return outroPar ? null : medida;
}

function paraPneu(nome: string): Atributos {
  const m = extrairMedida(nome);
  return m ? comValor({ largura: m.largura, perfil: m.perfil, aro: m.aro }) : {};
}

// ─── Marcas ────────────────────────────────────────────────────────────

/** Marcas reconhecidas, na escrita que vai para o cadastro. Palavra fora da lista pode não ser marca ("Bateria selada"). */
const MARCAS_BATERIA = ["ACDelco", "Bosch", "Cral", "Eletran", "Excell", "Heliar", "Kondor", "Moura", "Pioneiro", "Tudor", "Zetta"];
const MARCAS_OLEO = ["Castrol", "Elaion", "Havoline", "Ipiranga", "Lubrax", "Mobil", "Motul", "Petronas", "Repsol", "Selenia", "Shell", "Texaco", "Valvoline"];

const lerMarca = (chave: string, marcas: readonly string[]): string | null => {
  const achadas = marcas.filter((m) => new RegExp(`\\b${chaveNome(m)}\\b`).test(chave));
  return achadas.length === 1 ? achadas[0] ?? null : null;
};

// ─── Bateria, óleo, câmara e roda ──────────────────────────────────────

function paraBateria(nome: string): Atributos {
  return comValor({
    amperagem: unico(nome, /\b(\d{2,3})\s*A(?:h)?\b/gi, (m) => Number(m[1])),
    marca: lerMarca(chaveNome(nome), MARCAS_BATERIA),
  });
}

/** Graus "W" que existem na norma SAE: "W80" e "80W" são o mesmo óleo; "W40" sozinho não existe. */
const GRAUS_W = new Set([0, 5, 10, 15, 20, 25, 70, 75, 80, 85]);

function lerViscosidade(nome: string): string | null {
  // "5W30", "5w-30" e "5W-30" viram "5W-30"; "80W" e "W80" viram "80W".
  return unico(nome, /\b(\d{1,2})\s*W\s*-?\s*(\d{2,3})\b|\b(\d{1,2})\s*W\b|\bW\s*-?\s*(\d{2})\b/gi, (m) => {
    if (m[1]) return `${m[1]}W-${m[2]}`;
    const grau = Number(m[3] ?? m[4]);
    return GRAUS_W.has(grau) ? `${grau}W` : null;
  });
}

/** `opcao` quando só ela aparece no texto. */
function lerOpcao(chave: string, opcoes: ReadonlyArray<readonly [opcao: string, re: RegExp]>): string | null {
  const achadas = opcoes.filter(([, re]) => re.test(chave));
  return achadas.length === 1 ? achadas[0]?.[0] ?? null : null;
}

const USOS: ReadonlyArray<readonly [string, RegExp]> = [
  // "motor diesel" só quando o nome não diz que serve também para outro combustível.
  ["Motor diesel", /^(?!.*\b(gasolina|etanol|alcool|flex|gnv)\b)(?=.*\bmotor(es)?\b).*\bdiesel\b/],
  ["Motor", /^(?!.*\bdiesel\b).*\bmotor(es)?\b/],
  ["Transmissão", /\btransmissao\b(?! automatica)/],
  ["Direção hidráulica", /\bdirecao\b/],
  ["Câmbio automático", /\b(cambio automatico|transmissao automatica)\b/],
];
const TIPOS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Mineral", /\bmineral\b/],
  ["Semissintético", /\bsemi[\s-]?s?s?intetico\b/],
  // "tecnologia sintética" é propaganda de semissintético: só vale "sintético".
  ["Sintético", /(?<!\bsemi[\s-]?)\bsintetico\b/],
];

/** Litros da embalagem. Fração acima de 1 ("1.6L") pode ser a cilindrada do motor: fica de fora. */
function lerVolume(nome: string): number | null {
  return unico(nome, /(?<![\d.,])(\d{1,4}(?:[.,]\d{1,3})?)\s*(ml|lts?|litros?|l)\b/gi, (m) => {
    const n = Number((m[1] ?? "").replace(",", "."));
    const litros = m[2]?.toLowerCase() === "ml" ? n / 1000 : n;
    return litros > 0 && (litros < 1 || Number.isInteger(litros)) ? litros : Number.NaN;
  });
}

function paraOleo(nome: string): Atributos {
  const chave = chaveNome(nome);
  const volume = lerVolume(nome);
  return comValor({
    viscosidade: lerViscosidade(nome),
    uso: lerOpcao(chave, USOS),
    tipo: lerOpcao(chave, TIPOS),
    marca: lerMarca(chave, MARCAS_OLEO),
    volume: volume !== null && Number.isFinite(volume) ? volume : null,
  });
}

function paraCamara(nome: string): Atributos {
  const chave = chaveNome(nome);
  // "13/14" é uma faixa e "90/90-18" uma medida: nenhuma das duas é um aro só.
  const aro = /^camara(?: de)? ar\s+(?:aro\s+)?(\d{2})\b(?!\s*(?:[/.,-]|ou\b|e\b|a\b)\s*\d)/.exec(chave)?.[1];
  return comValor({
    aro: aro ? Number(aro) : null,
    aplicacao: lerOpcao(chave, [["Moto", /\bmotos?\b|\b(mg|rg|mj)-\d{2}\b/], ["Carro", /\bcarros?\b/]]),
  });
}

function paraRoda(nome: string): Atributos {
  return comValor({ aro: DOIS_AROS_DE_RODA.test(nome) ? null : unico(nome, /\baro\s+(\d{2})\b/gi, (m) => Number(m[1])) });
}
const DOIS_AROS_DE_RODA = /\baro\s+\d{2}\s*(?:\/|ou\b|e\b)\s*\d{2}\b/i;

const REGRAS: Record<string, (nome: string) => Atributos> = {
  pneu: paraPneu,
  "pneu remold": paraPneu,
  bateria: paraBateria,
  oleo: paraOleo,
  "camara de ar": paraCamara,
  roda: paraRoda,
};

/**
 * Tudo o que o nome diz para as categorias padrão, sem olhar quais características a loja cadastrou: para gravar,
 * use `atributosDoNome`. Categorias criadas depois não têm regra: devolve {}.
 */
export function extrairAtributos(categoria: string, nome: string): Atributos {
  return REGRAS[chaveNome(categoria)]?.(nome) ?? {};
}

/** O que dá para ler do nome E a categoria aceita: característica visível, do mesmo tipo e, na lista, uma das opções. */
export function atributosDoNome(categoria: Pick<Categoria, "nome" | "atributos">, nome: string): Atributos {
  const lidos = extrairAtributos(categoria.nome, nome);
  return Object.fromEntries(categoria.atributos.flatMap((def) => {
    const valor = lidos[def.chave];
    if (!def.ativo || valor === undefined || (typeof valor === "number") !== (def.tipo === "numero")) return [];
    if (def.tipo === "lista" && !(def.opcoes ?? []).includes(String(valor))) return [];
    // O volume é lido em litros: numa coluna em outra unidade o número estaria errado.
    if (def.chave === "volume" && def.sufixo?.trim().toLowerCase() !== "l") return [];
    return [[def.chave, valor]];
  }));
}
