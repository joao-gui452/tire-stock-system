/**
 * Parser PURO (sem banco, sem I/O) das linhas coladas na "lista de compras".
 * Exemplos entendidos:
 *   "4x 1757013"            → 4 × "1757013"
 *   "4 pneu 175/70 r13"     → 4 × "pneu 1757013"   (medida canonizada)
 *   "bateria moura 60A - 2" → 2 × "bateria moura 60A"
 *   "2un câmara de ar 14"   → 2 × "câmara de ar 14"
 *   "óleo 20w50 x3 @ 18,90" → 3 × "óleo 20w50" a R$ 18,90
 * Sem quantidade explícita assume 1 e marca `quantidadeAssumida`.
 */

export interface LinhaBruta {
  linha: number;
  textoOriginal: string;
}

export interface LinhaParseada extends LinhaBruta {
  termo: string;
  quantidade: number;
  quantidadeAssumida: boolean;
  custoUnitario: number | null;
}

const LARGURA = { min: 135, max: 335 };
const PERFIL = { min: 25, max: 95 };
const ARO = { min: 12, max: 24 };

const entre = (n: number, f: { min: number; max: number }): boolean => n >= f.min && n <= f.max;

/**
 * Converte qualquer escrita de medida de pneu para a forma colada "LLLPPAA":
 * "175/70 R13", "175/70R13", "175 70 13" e "1757013" viram "1757013".
 * Só converte quando largura/perfil/aro são plausíveis (evita comer outros números).
 */
export function canonizarMedidas(texto: string): string {
  return texto.replace(/(?<![\d/])(\d{3})\s*[/\-. ]?\s*(\d{2})\s*[/\-. ]?\s*(?:zr|r)?\s*(\d{2})(?![\d])/gi, (m, l: string, p: string, a: string) =>
    entre(Number(l), LARGURA) && entre(Number(p), PERFIL) && entre(Number(a), ARO) ? `${l}${p}${a}` : m,
  );
}

/** "250" → 250; "250,50" → 250.5; "1.250,50" → 1250.5; "1.250" → 1250. */
export function parseValor(bruto: string): number | null {
  let s = bruto.trim();
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const UNIDADE = String.raw`(?:un|und|unid|unidades?|pcs?|pç|pçs|x|×)`;
const RE_CUSTO = /(?:@|r\$)\s*(\d+(?:[.,]\d+)*)\s*$/i;
const RE_QTD_FIM_MARCADA = new RegExp(String.raw`(?:^|\s)[-–—:=x×]\s*(\d{1,4})\s*${UNIDADE}?\s*$`, "i");
const RE_QTD_FIM_UNIDADE = new RegExp(String.raw`(?:^|\s)(\d{1,4})\s*${UNIDADE}\s*$`, "i");
const RE_QTD_INICIO = new RegExp(String.raw`^(\d{1,4})\s*${UNIDADE}?\s+(\S.*)$`, "i");
const RE_QTD_INICIO_COLADA = new RegExp(String.raw`^(\d{1,4})\s*${UNIDADE}\s*(\S.*)$`, "i");

const limpar = (s: string): string =>
  s
    .replace(/[,;]+$/g, "")
    .replace(/\s+a\s*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

export function parsearLinha({ linha, textoOriginal }: LinhaBruta): LinhaParseada {
  let s = canonizarMedidas(textoOriginal.replace(/^[\s\-*•·]+/, "").trim());

  let custoUnitario: number | null = null;
  const custo = RE_CUSTO.exec(s);
  if (custo?.[1]) {
    custoUnitario = parseValor(custo[1]);
    if (custoUnitario !== null) s = limpar(s.slice(0, custo.index));
  }

  let quantidade: number | null = null;
  const fim = RE_QTD_FIM_MARCADA.exec(s) ?? RE_QTD_FIM_UNIDADE.exec(s);
  if (fim?.[1] && s.slice(0, fim.index).trim().length > 0) {
    quantidade = Number(fim[1]);
    s = s.slice(0, fim.index);
  } else {
    const ini = RE_QTD_INICIO_COLADA.exec(s) ?? RE_QTD_INICIO.exec(s);
    if (ini?.[1] && ini[2]) {
      quantidade = Number(ini[1]);
      s = ini[2];
    }
  }

  const valida = quantidade !== null && quantidade >= 1;
  return {
    linha,
    textoOriginal,
    termo: limpar(s),
    quantidade: valida ? (quantidade as number) : 1,
    quantidadeAssumida: !valida,
    custoUnitario,
  };
}

/** Quebra o texto colado em linhas úteis (ignora vazias; aceita ";" como separador). */
export function separarLinhas(texto: string): LinhaBruta[] {
  const saida: LinhaBruta[] = [];
  texto.split(/\r?\n/).forEach((l, i) => {
    for (const parte of l.split(";")) {
      const t = parte.trim();
      if (t.replace(/[-*•·\s]/g, "").length > 0) saida.push({ linha: i + 1, textoOriginal: t });
    }
  });
  return saida;
}

export const interpretarTexto = (texto: string): LinhaParseada[] => separarLinhas(texto).map(parsearLinha);
