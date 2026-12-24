import type { DescontoLinha } from "@borracharia/shared";

/** Um motivo de desconto com tudo o que foi dado por ele no período. */
export interface MotivoAgrupado {
  motivo: string;
  vezes: number;
  unidades: number;
  valor: number;
  /** Valor de tabela das unidades com desconto (base do percentual). */
  valorTabela: number;
}

const chaveMotivo = (m: string): string => m.trim().toLocaleLowerCase("pt-BR");

/** Agrupa as linhas por motivo (sem diferenciar caixa/espaços), do maior valor para o menor. */
export function agruparMotivos(linhas: readonly DescontoLinha[]): MotivoAgrupado[] {
  const mapa = new Map<string, MotivoAgrupado>();
  for (const l of linhas) {
    const k = chaveMotivo(l.motivo);
    const atual = mapa.get(k) ?? { motivo: l.motivo.trim(), vezes: 0, unidades: 0, valor: 0, valorTabela: 0 };
    atual.vezes += 1;
    atual.unidades += l.quantidade;
    atual.valor += l.desconto;
    atual.valorTabela += l.precoTabela * l.quantidade;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort((a, b) => b.valor - a.valor || b.vezes - a.vezes);
}

/** Desconto como fração do valor de tabela (0,1 = 10 %); null sem base. */
export function percentualDesconto(valor: number, valorTabela: number): number | null {
  return valorTabela > 0 ? valor / valorTabela : null;
}

/** Soma de uma lista de números (totais das linhas visíveis). */
export const somar = (valores: readonly number[]): number => valores.reduce((s, v) => s + v, 0);

/** dd/mm/aaaa a partir de AAAA-MM-DD. */
export const dataBR = (iso: string): string => iso.split("-").reverse().join("/");
