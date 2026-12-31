import type { AtributosProduto } from "./schemas.js";

/**
 * Leitura única de medida de pneu, viscosidade e amperagem dentro de um texto. A busca, a lista de compras e a
 * nota fiscal usam estas funções, então as escritas aceitas são as mesmas em todo lugar. Só funções puras.
 */

export interface Medida {
  /** Em milímetros; em medida de polegada ("10.00R20"), sem o ponto: 1000. */
  largura: number;
  perfil: number | null;
  aro: number;
  /** Diâmetro externo, só em 4x4 ("31x10.50R15"). */
  diametro: number | null;
  polegadas: boolean;
}

interface MedidaAchada extends Medida { inicio: number; fim: number }

const numero = (s: string | undefined): number => Number((s ?? "").replace(",", "."));
const entre = (n: number, min: number, max: number): boolean => n >= min && n <= max;

/** Letra só pode vir colada antes quando é a quantidade da lista ("4x175 70 13"). */
const INICIO_SOLTO = String.raw`(?<=^|[^\p{L}\d]|(?<![\p{L}\d])\d{1,4}x)(?<!\p{L}[-._/])(?<!\d[-._])`;
const ARO = String.raw`(\d{2}(?:[.,]5)?)(?!\d)`;
/** Depois do aro só cabe o sufixo de carga; outra letra indica código de fabricante. */
const FIM_SOLTO = String.raw`(?:(?=(?:C|LT|TL|TT)(?![\p{L}\d]))|(?![\p{L}\d]))`;

/**
 * Da escrita mais segura para a mais ambígua. Sem barra nem R os números precisam ter cara de medida, porque um
 * código de fabricante também pode ser uma sequência de números.
 */
const REGRAS: ReadonlyArray<{ re: RegExp; ler: (m: RegExpExecArray) => Medida | null }> = [
  { // 31x10.50R15
    re: new RegExp(String.raw`(?<!\d)(\d{2})\s?[x/]\s?(\d{1,2}[.,]\d{1,2})\s?-?\s?(?:Z?R|-)?\s?${ARO}`, "giu"),
    ler: (m) => {
      const [diametro, largura, aro] = [numero(m[1]), numero(m[2]), numero(m[3])];
      return entre(diametro, 25, 44) && entre(largura, 7, 16) && entre(aro, 12, 24) ? { diametro, largura, perfil: null, aro, polegadas: true } : null;
    },
  },
  { // 175/70 R13, 90/90-18, 295/80R22.5. Sem R nem traço, letra depois do aro é outra coisa ("50/60 10A").
    re: new RegExp(String.raw`(?<!\d)(\d{2,3})\s?/\s?(\d{2,3})\s?(?:(?:-|Z?R|B)\s?${ARO}|${ARO}${FIM_SOLTO})`, "giu"),
    ler: (m) => {
      const [largura, perfil, aro] = [numero(m[1]), numero(m[2]), numero(m[3] ?? m[4])];
      return largura >= 50 && entre(perfil, 20, 100) && entre(aro, 8, 25) ? { largura, perfil, aro, diametro: null, polegadas: false } : null;
    },
  },
  { // 10.00R20, 5.60-15
    re: new RegExp(String.raw`(?<![\d.,])(\d{1,2})[.,](\d{2})\s?(-|R|x)\s?${ARO}`, "giu"),
    ler: (m) => {
      const [largura, aro] = [numero(`${m[1]}${m[2]}`), numero(m[4])];
      // Com "x" também se escreve parafuso ("1.25x20"): só vale em largura de pneu de carro ou caminhão.
      return largura >= (m[3]?.toLowerCase() === "x" ? 450 : 200) && entre(aro, 8, 25) ? { largura, perfil: null, aro, diametro: null, polegadas: true } : null;
    },
  },
  { // 185R14, 1000R20
    re: new RegExp(String.raw`${INICIO_SOLTO}(\d{3,4})\s?Z?R\s?${ARO}${FIM_SOLTO}`, "giu"),
    ler: (m) => {
      const [largura, aro] = [numero(m[1]), numero(m[2])];
      return entre(largura, 125, 1400) && entre(aro, 8, 25) ? { largura, perfil: null, aro, diametro: null, polegadas: largura >= 400 } : null;
    },
  },
  { // 17570R13, 175 70 R13, 175-70-13, 175 70 13, 1757013
    re: new RegExp(String.raw`${INICIO_SOLTO}(\d{3})(\s?[/\-. ]?\s?)(\d{2})(\s?[/\-. ]?\s?)(Z?R)?\s?(\d{2})(?!\d|-\d)${FIM_SOLTO}`, "giu"),
    ler: (m) => {
      const [largura, perfil, aro] = [numero(m[1]), numero(m[3]), numero(m[6])];
      const colada = !m[2] && !m[4] && !m[5];
      const plausivel = entre(largura, 125, 335) && entre(perfil, 25, 95) && entre(aro, 10, 24) && perfil % 5 === 0 && largura % (colada ? 10 : 5) === (colada ? 5 : 0);
      return plausivel ? { largura, perfil, aro, diametro: null, polegadas: false } : null;
    },
  },
];

/** Todas as medidas do texto, na ordem das regras (a mais segura primeiro). */
function acharMedidas(texto: string): MedidaAchada[] {
  const achadas: MedidaAchada[] = [];
  if (!/\d{2}/.test(texto)) return achadas;
  for (const { re, ler } of REGRAS) {
    for (const m of texto.matchAll(re)) {
      const fim = m.index + m[0].length;
      if (achadas.some((a) => m.index < a.fim && fim > a.inicio)) continue;
      const medida = ler(m);
      if (medida) achadas.push({ ...medida, inicio: m.index, fim });
    }
  }
  return achadas;
}

/** Escrita única da medida, para comparar e mostrar: "175/70R13", "185R14", "31x10.5R15". */
export const escreverMedida = (m: Medida): string =>
  `${m.diametro === null ? "" : `${m.diametro}x`}${m.largura}${m.perfil === null ? "" : `/${m.perfil}`}R${m.aro}`;

export const medidasNoTexto = (texto: string): Medida[] => acharMedidas(texto);

export function trocarMedidas(texto: string, por: (m: Medida) => string): string {
  let saida = "";
  let ate = 0;
  for (const m of acharMedidas(texto).sort((a, b) => a.inicio - b.inicio)) {
    saida += texto.slice(ate, m.inicio) + por(m);
    ate = m.fim;
  }
  return saida + texto.slice(ate);
}

/** A medida do texto na escrita única; null se não há. */
export function medidaDePneu(texto: string): string | null {
  const [m] = acharMedidas(texto);
  return m ? escreverMedida(m) : null;
}

/** Medida gravada nas características; null se faltar largura ou aro. */
export function medidaDosAtributos({ largura, perfil, aro }: AtributosProduto): Medida | null {
  if (typeof largura !== "number" || typeof aro !== "number") return null;
  return { largura, perfil: typeof perfil === "number" ? perfil : null, aro, diametro: null, polegadas: largura >= 400 };
}

// ─── Viscosidade, amperagem, volume e código ───────────────────────────────────────────
const MULTIGRAU = /(?<![\p{L}\d.,])(\d{1,2})\s?(w)\s?-?\s?(\d{2,3})(?![\p{L}\d])/giu;
const FRIO_MOTOR = new Set([0, 5, 10, 15, 20, 25]);
const QUENTE_MOTOR = new Set([8, 12, 16, 20, 30, 40, 50, 60]);
const FRIO_CAMBIO = new Set([70, 75, 80, 85]);
const QUENTE_CAMBIO = new Set([80, 85, 90, 110, 140, 190, 250]);

/** "5W-30", "5w 30" e "05W30" viram "5W30". Só graus que existem: "lâmpada 5W 10 un" fica como está. */
export const juntarViscosidade = (texto: string): string =>
  texto.replace(MULTIGRAU, (original, a: string, w: string, b: string) => {
    const [frio, quente] = [Number(a), Number(b)];
    const existe = (FRIO_MOTOR.has(frio) && QUENTE_MOTOR.has(quente)) || (FRIO_CAMBIO.has(frio) && QUENTE_CAMBIO.has(quente));
    return existe ? `${frio}${w}${quente}` : original;
  });

/** Grau único: "W80" e "80W" são o mesmo óleo. */
export const virarGrauUnico = (texto: string): string => texto.replace(/(?<![\p{L}\d])(w)(\d{2})(?![\p{L}\d])/giu, "$2$1");

/** "60AH" e "60 Ah" viram "60A". O "A" separado só conta no fim ou antes de palavra ("2 a 300" é preço). */
export const juntarAmperagem = (texto: string): string => texto.replace(/(?<![\p{L}\d.,])(\d{2,3})(?:\s?(a)h|(a)|\s(a)(?!\s?\d))(?![\p{L}\d])/giu, (_, n: string) => `${n}a`);

/** "300 ml", "1 L", "1lt" e "1 litro" viram "300ml" e "1l". O "L" separado só vale em volume de embalagem ("aro 13 l" não é). */
export const juntarVolume = (texto: string): string =>
  texto.replace(/(?<![\p{L}\d.,/])(\d{1,4}(?:[.,]\d{1,2})?)(\s?)(ml|l(?:ts?|itr?o?s?)?)(?![\p{L}\d])/giu, (original, n: string, espaco: string, unidade: string) => {
    if (unidade.toLowerCase() === "ml") return `${n}ml`;
    const litros = numero(n);
    return espaco === "" || unidade.length > 1 || litros <= 5 || [10, 20, 200].includes(litros) ? `${n}l` : original;
  });

/** "DOT 4" e "DOT-4" viram "DOT4" (fluido de freio). */
export const juntarDot = (texto: string): string => texto.replace(/(?<![\p{L}\d])(dot)[\s-]{1,3}(\d)/giu, "$1$2");

const E_GRANDEZA = /^(?:\d+(?:\.\d+)?(?:w[\d-]*|ah?|ml|lt?)|[\d./x-]+z?r[\d.]*)$/;

/**
 * Letra O e número zero se confundem em código de fabricante: "WOB123" e "W0B123" viram a mesma palavra. Só em
 * palavra que mistura letra e número e não é medida, viscosidade, amperagem nem volume. Espera minúsculas.
 */
export const zeroPorO = (palavra: string): string =>
  /\d/.test(palavra) && /[a-z]/.test(palavra) && !E_GRANDEZA.test(palavra) ? palavra.replace(/o/g, "0") : palavra;
