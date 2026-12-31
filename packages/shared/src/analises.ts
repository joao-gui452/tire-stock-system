import { z } from "zod";
import { produtoSchema } from "./schemas.js";

export const URGENCIAS = ["CRITICO", "ATENCAO", "OK"] as const;
export type Urgencia = (typeof URGENCIAS)[number];

/** Período em datas locais (fuso do negócio). Sem `de`/`ate`: últimos 30 dias. */
export const periodoQuerySchema = z.object({
  de: z.string().date().optional(),
  ate: z.string().date().optional(),
});
export type PeriodoQuery = z.infer<typeof periodoQuerySchema>;

export const periodoSchema = z.object({ de: z.string().date(), ate: z.string().date() });
export type Periodo = z.infer<typeof periodoSchema>;

/** O que descreve o produto nas análises: a categoria e as características do cadastro, as mesmas de `GET /produtos`. */
const caracteristicasSchema = produtoSchema.pick({ categoria: true, categoriaId: true, atributos: true, atributosNa: true, medida: true });
export type CaracteristicasProduto = z.infer<typeof caracteristicasSchema>;

// ─── O que devo comprar? ───────────────────────────────────────────────
export const sugestaoCompraSchema = caracteristicasSchema.extend({
  produtoId: z.string().uuid(),
  nome: z.string(),
  saldo: z.number().int(),
  estoqueMinimo: z.number().int(),
  /** Demanda dinâmica: unidades por dia (média ponderada 30/60/90 dias). */
  vendaDia: z.number(),
  /** Quantos dias o saldo dura no ritmo atual; null se não há vendas. */
  diasEstoque: z.number().nullable(),
  urgencia: z.enum(URGENCIAS),
  quantidadeSugerida: z.number().int(),
  fornecedorId: z.string().uuid().nullable(),
  fornecedorNome: z.string().nullable(),
  prazoDias: z.number().int(),
  custo: z.number().nullable(),
  precoTabela: z.number().nullable(),
  /** (preço de tabela − custo) × quantidade sugerida; null se faltar preço ou custo. */
  lucroPotencial: z.number().nullable(),
  /** Explicação legível: por que esta sugestão. */
  motivo: z.string(),
});
export type SugestaoCompra = z.infer<typeof sugestaoCompraSchema>;

export const comprarRespostaSchema = z.object({
  geradoEm: z.string(),
  folgaDias: z.number().int(),
  /** Dias de histórico de vendas disponíveis (limita a confiança da demanda). */
  diasHistorico: z.number().int(),
  totais: z.object({ criticos: z.number().int(), atencao: z.number().int() }),
  itens: z.array(sugestaoCompraSchema),
});
export type ComprarResposta = z.infer<typeof comprarRespostaSchema>;

// ─── Margem ────────────────────────────────────────────────────────────
const linhaMargemBase = z.object({
  unidades: z.number().int(),
  receita: z.number(),
  lucro: z.number(),
  /** lucro ÷ receita COM custo conhecido; null se nenhuma venda tinha custo. */
  margem: z.number().nullable(),
  /** Receita de itens sem custo (fora do cálculo da margem). */
  receitaSemCusto: z.number(),
});

export const margemProdutoSchema = caracteristicasSchema.merge(linhaMargemBase).extend({
  produtoId: z.string().uuid(),
  nome: z.string(),
  semCusto: z.boolean(),
});
export type MargemProduto = z.infer<typeof margemProdutoSchema>;

export const margemCategoriaSchema = linhaMargemBase.extend({ categoria: z.string() });
export type MargemCategoria = z.infer<typeof margemCategoriaSchema>;

export const margemRespostaSchema = z.object({
  periodo: periodoSchema,
  geral: linhaMargemBase,
  porCategoria: z.array(margemCategoriaSchema),
  porProduto: z.array(margemProdutoSchema),
});
export type MargemResposta = z.infer<typeof margemRespostaSchema>;

// ─── Giro ──────────────────────────────────────────────────────────────
export const giroItemSchema = caracteristicasSchema.extend({
  produtoId: z.string().uuid(),
  nome: z.string(),
  saldo: z.number().int(),
  unidadesVendidas: z.number().int(),
  /** unidades vendidas no período ÷ saldo atual; null se não há saldo. */
  giro: z.number().nullable(),
  /** Dias que o saldo dura no ritmo do período; null se não vendeu. */
  diasCobertura: z.number().nullable(),
  /** Tem saldo e não vendeu nada no período. */
  parado: z.boolean(),
  /** saldo × custo de quem está parado; null se sem custo. */
  capitalParado: z.number().nullable(),
});
export type GiroItem = z.infer<typeof giroItemSchema>;

export const giroRespostaSchema = z.object({
  periodo: periodoSchema,
  totalCapitalParado: z.number(),
  itens: z.array(giroItemSchema),
});
export type GiroResposta = z.infer<typeof giroRespostaSchema>;

// ─── Resumo ────────────────────────────────────────────────────────────
export const motivoDescontoSchema = z.object({ motivo: z.string(), vezes: z.number().int(), valor: z.number() });
export type MotivoDesconto = z.infer<typeof motivoDescontoSchema>;

export const resumoRespostaSchema = z.object({
  periodo: periodoSchema,
  faturamento: z.number(),
  lucro: z.number(),
  margem: z.number().nullable(),
  vendas: z.number().int(),
  vendasCanceladas: z.number().int(),
  itensVendidos: z.number().int(),
  ticketMedio: z.number().nullable(),
  /** Quanto foi dado de desconto (tabela − cobrado) nas vendas com preço de tabela conhecido. */
  descontoTotal: z.number(),
  acrescimoTotal: z.number(),
  topMotivosDesconto: z.array(motivoDescontoSchema),
});
export type ResumoResposta = z.infer<typeof resumoRespostaSchema>;

// ─── Descontos (todas as linhas do período) ────────────────────────────
export const descontoLinhaSchema = caracteristicasSchema.extend({
  vendaId: z.string().uuid(),
  /** Data local da venda (AAAA-MM-DD). */
  data: z.string().date(),
  produtoId: z.string().uuid(),
  produto: z.string(),
  motivo: z.string(),
  quantidade: z.number().int(),
  precoTabela: z.number(),
  precoCobrado: z.number(),
  /** (tabela − cobrado) × quantidade. */
  desconto: z.number(),
});
export type DescontoLinha = z.infer<typeof descontoLinhaSchema>;

export const descontosRespostaSchema = z.object({
  periodo: periodoSchema,
  totalDesconto: z.number(),
  itens: z.array(descontoLinhaSchema),
});
export type DescontosResposta = z.infer<typeof descontosRespostaSchema>;
