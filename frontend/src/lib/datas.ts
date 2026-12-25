/**
 * Datas: o usuário vê e digita dd/mm/aaaa; a API e o estado interno usam ISO (YYYY-MM-DD).
 * Tudo aqui é lógica pura (sem DOM), testada em datas.test.ts.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

export const diasDoMes = (ano: number, mes: number): number => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** Confere se ano/mês/dia formam uma data real (31/02 e 29/02 em ano comum são inválidos). */
export function dataExiste(ano: number, mes: number, dia: number): boolean {
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) return false;
  if (ano < 1 || ano > 9999 || mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= diasDoMes(ano, mes);
}

const pad = (n: number, tam: number): string => String(n).padStart(tam, "0");

/** "2026-12-25" -> "25/12/2026". Devolve "" se não for um ISO de data válido. */
export function isoParaBr(iso: string): string {
  const m = ISO_RE.exec(iso);
  if (!m) return "";
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return dataExiste(ano, mes, dia) ? `${pad(dia, 2)}/${pad(mes, 2)}/${pad(ano, 4)}` : "";
}

/** "25/12/2026" -> "2026-12-25". Devolve "" se estiver incompleta ou for uma data inexistente. */
export function brParaIso(br: string): string {
  const m = BR_RE.exec(br.trim());
  if (!m) return "";
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return dataExiste(ano, mes, dia) ? `${pad(ano, 4)}-${pad(mes, 2)}-${pad(dia, 2)}` : "";
}

/** Máscara de digitação: só dígitos (máx. 8) com barras automáticas. Aceita texto colado. */
export function aplicarMascaraData(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** Colar "2026-12-25" também funciona: converte para dd/mm/aaaa antes de aplicar a máscara. */
export function normalizarEntradaData(texto: string): string {
  const t = texto.trim();
  return ISO_RE.test(t) ? isoParaBr(t) : aplicarMascaraData(t);
}

export interface ResultadoData {
  /** ISO (YYYY-MM-DD) quando válida, senão "". */
  iso: string;
  /** Mensagem em português; null quando vazio, incompleto em digitação ou válido. */
  erro: string | null;
}

/** Valida o texto dd/mm/aaaa. `min`/`max` são ISO opcionais. Texto vazio não é erro (obrigatoriedade é do formulário). */
export function validarDataBr(texto: string, opcoes: { min?: string | undefined; max?: string | undefined } = {}): ResultadoData {
  if (texto === "") return { iso: "", erro: null };
  if (!BR_RE.test(texto)) return { iso: "", erro: "Digite a data completa no formato dd/mm/aaaa." };
  const iso = brParaIso(texto);
  if (iso === "") return { iso: "", erro: "Essa data não existe." };
  if (opcoes.min && iso < opcoes.min) return { iso: "", erro: `A data não pode ser anterior a ${isoParaBr(opcoes.min)}.` };
  if (opcoes.max && iso > opcoes.max) return { iso: "", erro: `A data não pode ser posterior a ${isoParaBr(opcoes.max)}.` };
  return { iso, erro: null };
}

export interface EstadoCampoData {
  /** O que está escrito no campo (dd/mm/aaaa). */
  texto: string;
  /** Valor ISO que o formulário tem agora. */
  valor: string;
  /** Último valor ISO que o próprio campo informou ao formulário. */
  informado: string;
  min?: string | undefined;
  max?: string | undefined;
}

/**
 * Acerta texto e valor quando algo muda fora da digitação. `informar` é o ISO a mandar ao formulário (null = nada).
 * - O formulário trocou o valor (ex.: atalho "30 dias"): o texto acompanha.
 * - A data estava recusada e o novo min/max a aceita: informa a data, sem precisar digitar de novo.
 * Só vai de vazio para uma data, nunca o contrário: dois campos que se limitam um ao outro não entram em laço.
 */
export function reconciliarCampoData({ texto, valor, informado, min, max }: EstadoCampoData): { texto: string; informar: string | null } {
  if (valor !== informado) return { texto: brParaIso(texto) === valor ? texto : isoParaBr(valor), informar: null };
  if (valor !== "") return { texto, informar: null };
  const { iso } = validarDataBr(texto, { min, max });
  return { texto, informar: iso === "" ? null : iso };
}

/** "2026-12-25" ou instante ISO 8601 -> "25/12/2026" no fuso informado (instantes) — datas puras não sofrem fuso. */
export function formatarDataIso(valor: string, fuso?: string): string {
  if (ISO_RE.test(valor)) return isoParaBr(valor);
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "—";
  return partes(d, fuso, false);
}

export function formatarDataHoraIso(valor: string, fuso?: string): string {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "—";
  return partes(d, fuso, true);
}

function partes(d: Date, fuso: string | undefined, comHora: boolean): string {
  // Montado à mão com formatToParts: independe do idioma do navegador.
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const v = (t: string): string => p.find((x) => x.type === t)?.value ?? "";
  const data = `${v("day")}/${v("month")}/${v("year")}`;
  return comHora ? `${data} ${v("hour")}:${v("minute")}` : data;
}
