import { z } from "zod";
import { listaLimitada } from "./limites.js";
import { motivoSchema } from "./schemas.js";

const dinheiro = z.number().finite().min(0).max(1_000_000).multipleOf(0.01);

/**
 * Item de venda. `precoUnitario` é o preço COBRADO. Se diferir do preço de tabela do produto
 * (para menos ou para mais), `motivoPreco` é obrigatório — a regra é conferida no servidor,
 * que é quem conhece o preço de tabela.
 */
export const vendaItemInputSchema = z.object({
  produtoId: z.string().uuid(),
  quantidade: z.number().int().min(1).max(10_000),
  precoUnitario: dinheiro,
  motivoPreco: motivoSchema.nullable().default(null),
});
export type VendaItemInput = z.infer<typeof vendaItemInputSchema>;

export const vendaInputSchema = z.object({
  /** Vínculo com a tabela `cliente` (fase 5). Quando presente, o servidor resolve o nome. */
  clienteId: z.string().uuid().nullable().default(null),
  /** Legado: nome livre, usado só quando não há `clienteId`. */
  clienteNome: z.string().trim().min(2).max(120).nullable().default(null),
  itens: listaLimitada(vendaItemInputSchema, { min: 1, max: 100 }),
});
export type VendaInput = z.infer<typeof vendaInputSchema>;

export const STATUS_VENDA = ["CONCLUIDA", "CANCELADA"] as const;
export type StatusVenda = (typeof STATUS_VENDA)[number];

export const vendaItemSchema = z.object({
  produtoId: z.string().uuid(),
  produtoNome: z.string(),
  quantidade: z.number().int(),
  precoTabela: z.number().nullable(),
  precoCobrado: z.number(),
  /** Custo congelado no momento da venda (null se o produto não tinha custo ou se quem pede não pode ver). */
  custo: z.number().nullable(),
  motivoPreco: z.string().nullable(),
});
export type VendaItem = z.infer<typeof vendaItemSchema>;

export const vendaSchema = z.object({
  id: z.string().uuid(),
  numero: z.number().int(),
  status: z.enum(STATUS_VENDA),
  clienteId: z.string().uuid().nullable(),
  clienteNome: z.string().nullable(),
  usuarioNome: z.string().nullable(),
  criadoEm: z.string(),
  total: z.number(),
  /** Soma de (cobrado − custo) × qtd dos itens com custo conhecido; null para quem não pode ver (funcionário). */
  lucro: z.number().nullable(),
  /** Quantos itens ficaram sem custo (lucro subestimado). */
  itensSemCusto: z.number().int(),
  canceladaEm: z.string().nullable(),
  motivoCancelamento: z.string().nullable(),
  itens: z.array(vendaItemSchema),
});
export type Venda = z.infer<typeof vendaSchema>;

export const vendaResumoSchema = vendaSchema.omit({ itens: true }).extend({ qtdItens: z.number().int() });
export type VendaResumo = z.infer<typeof vendaResumoSchema>;

export const vendaFiltroSchema = z.object({
  de: z.string().date().optional(),
  ate: z.string().date().optional(),
  status: z.enum(STATUS_VENDA).optional(),
  clienteId: z.string().uuid().optional(),
});
export type VendaFiltro = z.infer<typeof vendaFiltroSchema>;

export const cancelarVendaSchema = z.object({ motivo: motivoSchema });
export type CancelarVenda = z.infer<typeof cancelarVendaSchema>;
