import type { Veiculo } from "@borracharia/shared";
import type { CategoriaInferida } from "./normalizar.js";

/** Valor de célula já "achatado": número, texto (inclui marcadores de erro como "#N/A") ou vazio. */
export type Celula = string | number | null;

export interface ProdutoBruto {
  linha: number;
  nome: string;
  tipo: Celula;
  custo: Celula;
  preco: Celula;
}

export interface MovimentoBruto {
  linha: number;
  produto: string;
  /** Preço de venda por unidade (coluna "Preço"). */
  preco: Celula;
  /** Coluna "Lucro/Gasto (p/u)": nas entradas, negativo = gasto por unidade. */
  lucroGasto: Celula;
  /** Data como serial do Excel. */
  data: Celula;
  quantidade: Celula;
  entradaSaida: Celula;
}

export interface EstoqueBruto {
  linha: number;
  produto: string;
  quantidade: Celula;
}

export interface PlanilhaBruta {
  produtos: ProdutoBruto[];
  movimentos: MovimentoBruto[];
  estoque: EstoqueBruto[];
}

export interface ProdutoPlano {
  chave: string;
  nome: string;
  categoria: CategoriaInferida;
  veiculo: Veiculo | null;
  custo: number | null;
  precoTabela: number | null;
  /** true quando o produto só aparece nos movimentos (não está na aba "Base de dados"). */
  soNosMovimentos: boolean;
}

export interface MovimentoPlano {
  linha: number;
  produtoChave: string;
  tipo: "COMPRA" | "VENDA";
  /** Delta com sinal: COMPRA positivo, VENDA negativo. */
  quantidade: number;
  precoUnitario: number | null;
  /** Data/hora "relógio de parede" (ISO sem fuso), interpretada no fuso configurado ao gravar. */
  dataLocal: string;
}

export interface Descarte {
  linha: number;
  motivo: string;
  detalhe: string;
}

export interface Relatorio {
  produtosLidosBase: number;
  duplicatas: { nome: string; linhas: number[] }[];
  precosDescartados: { produto: string; campo: "custo" | "preco"; valor: string; motivo: string }[];
  veiculosNaoReconhecidos: { produto: string; valor: string }[];
  produtosSoNosMovimentos: string[];
  movimentosLidos: number;
  movimentosDescartados: Descarte[];
  saldoNegativoNoHistorico: { produto: string; menorSaldo: number }[];
  divergenciasEstoque: { produto: string; planilha: number; calculado: number }[];
  produtosSemCusto: number;
  produtosSemPreco: number;
}

export interface Plano {
  produtos: ProdutoPlano[];
  movimentos: MovimentoPlano[];
  relatorio: Relatorio;
}
