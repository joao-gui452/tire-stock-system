import type { CaracteristicasProduto, Categoria, MargemProduto } from "@borracharia/shared";
import { montarAbas, produtosDaAba, type Aba } from "./categorias";

/** Regras puras das tabelas das Análises: abas com movimento e totais. Colunas e abas vêm das de Produtos. */

export type Metrica = "faturamento" | "lucro" | "margem" | "vendas";

/** Chave da coluna numérica que cada métrica do painel ordena. */
export const COLUNA_DA_METRICA: Record<Metrica, string> = {
  faturamento: "receita",
  lucro: "lucro",
  margem: "margem",
  vendas: "unidades",
};

/** As abas de Produtos, na mesma ordem, só com as que têm alguma linha. Categoria oculta aparece apenas no Resumo. */
export const abasComLinhas = (categorias: readonly Categoria[], linhas: readonly CaracteristicasProduto[]): Aba[] =>
  montarAbas(categorias).filter((aba) => produtosDaAba(linhas, aba).length > 0);

/** Como em Produtos: medida (ou a categoria, no Resumo) junto do nome, depois os números, depois as características. */
export function ordenarColunas<C extends { chave: string }>(nome: C, proprias: readonly C[], numeros: readonly C[]): C[] {
  const juntoDoNome = (c: C) => c.chave === "medida" || c.chave === "categoria";
  return [nome, ...proprias.filter(juntoDoNome), ...numeros, ...proprias.filter((c) => !juntoDoNome(c))];
}

export interface Totais {
  linhas: number;
  unidades: number;
  receita: number;
  lucro: number;
  /** lucro ÷ receita dos itens com custo; null se nenhum tinha custo. */
  margem: number | null;
}

/** Soma o que está visível. A margem ignora a receita sem custo (igual ao backend). */
export function totalizar(linhas: readonly MargemProduto[]): Totais {
  let unidades = 0;
  let receita = 0;
  let lucro = 0;
  let receitaComCusto = 0;
  for (const l of linhas) {
    unidades += l.unidades;
    receita += l.receita;
    lucro += l.lucro;
    receitaComCusto += l.receita - l.receitaSemCusto;
  }
  return {
    linhas: linhas.length,
    unidades,
    receita: Math.round(receita * 100) / 100,
    lucro: Math.round(lucro * 100) / 100,
    margem: receitaComCusto > 0 ? lucro / receitaComCusto : null,
  };
}
