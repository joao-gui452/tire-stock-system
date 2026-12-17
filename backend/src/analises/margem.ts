import { CASAS_TAXA } from "./config.js";
import { arredondar } from "./numeros.js";

/** Margem = lucro ÷ receita; null quando não há receita para comparar. */
export function calcularMargem(receita: number, lucro: number): number | null {
  return receita > 0 ? arredondar(lucro / receita, CASAS_TAXA) : null;
}

export interface LinhaVenda {
  quantidade: number;
  precoCobrado: number | null;
  custo: number | null;
}

export interface AgregadoMargem {
  unidades: number;
  receita: number;
  lucro: number;
  margem: number | null;
  receitaSemCusto: number;
}

/**
 * Agrega linhas de venda. A margem usa só a receita de itens COM custo — item sem custo não pode
 * "inflar" a margem para 100%; a receita dele aparece à parte em `receitaSemCusto`.
 * Linhas sem preço (histórico sem valor) contam unidades, mas não receita.
 */
export function agregarMargem(linhas: readonly LinhaVenda[]): AgregadoMargem {
  let unidades = 0;
  let receita = 0;
  let lucro = 0;
  let receitaComCusto = 0;
  let receitaSemCusto = 0;
  for (const l of linhas) {
    unidades += l.quantidade;
    if (l.precoCobrado === null) continue;
    const valor = l.precoCobrado * l.quantidade;
    receita += valor;
    if (l.custo === null) receitaSemCusto += valor;
    else {
      receitaComCusto += valor;
      lucro += (l.precoCobrado - l.custo) * l.quantidade;
    }
  }
  return {
    unidades,
    receita: arredondar(receita, 2),
    lucro: arredondar(lucro, 2),
    margem: calcularMargem(receitaComCusto, lucro),
    receitaSemCusto: arredondar(receitaSemCusto, 2),
  };
}
