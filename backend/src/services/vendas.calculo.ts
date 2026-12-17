import type { VendaItem } from "@borracharia/shared";

const arredondar = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

/** Qualquer diferença entre o preço cobrado e o de tabela (ou tabela ausente) exige motivo. */
export function exigeMotivoPreco(precoTabela: number | null, precoCobrado: number): boolean {
  return precoTabela === null || arredondar(precoTabela) !== arredondar(precoCobrado);
}

type ItemCalculo = Pick<VendaItem, "quantidade" | "precoCobrado" | "custo">;

export interface TotaisVenda {
  total: number;
  lucro: number;
  itensSemCusto: number;
}

/** Lucro soma só os itens com custo conhecido; `itensSemCusto` avisa que ele está subestimado. */
export function calcularTotais(itens: ItemCalculo[]): TotaisVenda {
  let total = 0;
  let lucro = 0;
  let itensSemCusto = 0;
  for (const i of itens) {
    total += i.precoCobrado * i.quantidade;
    if (i.custo === null) itensSemCusto += 1;
    else lucro += (i.precoCobrado - i.custo) * i.quantidade;
  }
  return { total: arredondar(total), lucro: arredondar(lucro), itensSemCusto };
}
