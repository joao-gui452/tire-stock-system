/**
 * Contas do calendário e dos atalhos de período. Datas são sempre ISO (YYYY-MM-DD) e as contas usam UTC,
 * então o fuso do aparelho nunca muda o dia. Lógica pura (sem DOM), testada em calendario.test.ts.
 */
import { diasDoMes } from "./datas";

const PRIMEIRA = "0001-01-01";
const ULTIMA = "9999-12-31";
const SEMANAS = 6;

export const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"] as const;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"] as const;

export interface Limites { min?: string | undefined; max?: string | undefined }

function partes(iso: string): { ano: number; mes: number; dia: number } {
  return { ano: Number(iso.slice(0, 4)), mes: Number(iso.slice(5, 7)), dia: Number(iso.slice(8, 10)) };
}

function montar(ano: number, mes: number, dia: number): string {
  if (ano < 1) return PRIMEIRA;
  if (ano > 9999) return ULTIMA;
  return `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function emUtc(iso: string): Date {
  const { ano, mes, dia } = partes(iso);
  const d = new Date(0);
  // `Date.UTC` leria os anos 0 a 99 como 1900 a 1999.
  d.setUTCFullYear(ano, mes - 1, dia);
  return d;
}

const diaDaSemana = (iso: string): number => emUtc(iso).getUTCDay();

export function somarDias(iso: string, dias: number): string {
  const d = emUtc(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return montar(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Mesmo dia em outro mês; se ele não existir lá, o último do mês (31/01 + 1 = 28/02 ou 29/02). */
export function somarMeses(iso: string, meses: number): string {
  const { ano, mes, dia } = partes(iso);
  const total = ano * 12 + (mes - 1) + meses;
  const novoAno = Math.floor(total / 12);
  const novoMes = total - novoAno * 12 + 1;
  return montar(novoAno, novoMes, Math.min(dia, diasDoMes(novoAno, novoMes)));
}

export const inicioDaSemana = (iso: string): string => somarDias(iso, -diaDaSemana(iso));
export const fimDaSemana = (iso: string): string => somarDias(iso, 6 - diaDaSemana(iso));
export const mesmoMes = (a: string, b: string): boolean => a.slice(0, 7) === b.slice(0, 7);

export const dentroDosLimites = (iso: string, { min, max }: Limites): boolean => (!min || iso >= min) && (!max || iso <= max);

/** A data permitida mais próxima. */
export function limitar(iso: string, { min, max }: Limites): string {
  if (max && iso > max) return max;
  if (min && iso < min) return min;
  return iso;
}

/** O mês de `iso` em semanas de domingo a sábado. São sempre 6, para o calendário não mudar de altura. */
export function semanasDoMes(iso: string): string[][] {
  const inicio = inicioDaSemana(`${iso.slice(0, 7)}-01`);
  return Array.from({ length: SEMANAS }, (_, s) => Array.from({ length: 7 }, (_, d) => somarDias(inicio, s * 7 + d)));
}

/** "dezembro de 2026" */
export function tituloDoMes(iso: string): string {
  const { ano, mes } = partes(iso);
  return `${MESES[mes - 1] ?? ""} de ${ano}`;
}

/** "quarta-feira, 30 de dezembro de 2026" */
export const dataPorExtenso = (iso: string): string => `${DIAS_SEMANA[diaDaSemana(iso)] ?? ""}, ${partes(iso).dia} de ${tituloDoMes(iso)}`;

/** Para onde a tecla leva dentro do calendário; null se ela não é de navegação. */
export function moverPorTecla(iso: string, tecla: string, comShift: boolean): string | null {
  switch (tecla) {
    case "ArrowLeft": return somarDias(iso, -1);
    case "ArrowRight": return somarDias(iso, 1);
    case "ArrowUp": return somarDias(iso, -7);
    case "ArrowDown": return somarDias(iso, 7);
    case "Home": return inicioDaSemana(iso);
    case "End": return fimDaSemana(iso);
    case "PageUp": return somarMeses(iso, comShift ? -12 : -1);
    case "PageDown": return somarMeses(iso, comShift ? 12 : 1);
    default: return null;
  }
}

export interface Periodo { de: string; ate: string }

export const ATALHOS_PERIODO = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "ontem", rotulo: "Ontem" },
  { id: "7-dias", rotulo: "7 dias" },
  { id: "este-mes", rotulo: "Este mês" },
] as const;
export type AtalhoPeriodo = (typeof ATALHOS_PERIODO)[number]["id"];

/** Período do atalho. "7 dias" conta com hoje, como nas análises. */
export function periodoDoAtalho(id: AtalhoPeriodo, hoje: string): Periodo {
  switch (id) {
    case "hoje": return { de: hoje, ate: hoje };
    case "ontem": { const ontem = somarDias(hoje, -1); return { de: ontem, ate: ontem }; }
    case "7-dias": return { de: somarDias(hoje, -6), ate: hoje };
    case "este-mes": return { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
  }
}

/**
 * Atalho que corresponde ao período escolhido. Dois podem coincidir (no dia 1º, "Hoje" e "Este mês"):
 * nesse caso vale o último que a pessoa tocou.
 */
export function atalhoAtivo({ de, ate }: Periodo, hoje: string, tocado: AtalhoPeriodo | null): AtalhoPeriodo | null {
  const iguais = ATALHOS_PERIODO.map((a) => a.id).filter((id) => {
    const p = periodoDoAtalho(id, hoje);
    return p.de === de && p.ate === ate;
  });
  return iguais.find((id) => id === tocado) ?? iguais[0] ?? null;
}

interface Retangulo { left: number; top: number; right: number; bottom: number }
interface Tamanho { largura: number; altura: number }

const MARGEM_TELA = 8;
const DISTANCIA = 4;

/**
 * Canto superior esquerdo do calendário, colado ao campo e sempre dentro da tela: embaixo; sem espaço, em cima;
 * sem espaço nos dois, ao lado.
 */
export function posicionarCalendario(campo: Retangulo, painel: Tamanho, tela: Tamanho): { left: number; top: number } {
  const prender = (v: number, tamanho: number, total: number): number => Math.max(MARGEM_TELA, Math.min(v, total - tamanho - MARGEM_TELA));
  const left = prender(campo.left, painel.largura, tela.largura);

  const embaixo = campo.bottom + DISTANCIA;
  if (embaixo + painel.altura + MARGEM_TELA <= tela.altura) return { left, top: Math.max(MARGEM_TELA, embaixo) };
  const emCima = campo.top - DISTANCIA - painel.altura;
  if (emCima >= MARGEM_TELA) return { left, top: Math.min(emCima, tela.altura - painel.altura - MARGEM_TELA) };

  const top = prender(campo.top, painel.altura, tela.altura);
  const aDireita = campo.right + DISTANCIA;
  if (aDireita + painel.largura + MARGEM_TELA <= tela.largura) return { left: aDireita, top };
  const aEsquerda = campo.left - DISTANCIA - painel.largura;
  return { left: aEsquerda >= MARGEM_TELA ? aEsquerda : left, top };
}
