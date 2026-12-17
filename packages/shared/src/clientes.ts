import { z } from "zod";
import { motivoSchema } from "./schemas.js";
import { vendaResumoSchema } from "./vendas.js";

const telefoneSchema = z
  .string()
  .trim()
  .regex(/^[0-9()+\-\s]{8,20}$/, "Telefone inválido (use apenas números, DDD, espaços, + ou -)");

/** Colapsa espaços internos: "maria   silva" e "Maria Silva" são o mesmo nome (a unicidade só olha caixa e bordas). */
const nomeCliente = z.string().trim().min(2).max(120).transform((n) => n.replace(/\s+/g, " "));

export const clienteInputSchema = z.object({
  nome: nomeCliente,
  telefone: telefoneSchema.nullable().default(null),
  observacao: z.string().trim().max(300).nullable().default(null),
});
export type ClienteInput = z.infer<typeof clienteInputSchema>;

/** Edição parcial: qualquer alteração exige motivo (vai para a auditoria). */
export const clientePatchSchema = clienteInputSchema
  .partial()
  .extend({ motivo: motivoSchema })
  .refine((v) => Object.keys(v).some((k) => k !== "motivo"), { message: "Informe ao menos um campo para alterar" });
export type ClientePatch = z.infer<typeof clientePatchSchema>;

export const desativarClienteSchema = z.object({ motivo: motivoSchema });
export type DesativarCliente = z.infer<typeof desativarClienteSchema>;

export const clienteSchema = clienteInputSchema.extend({
  id: z.string().uuid(),
  ativo: z.boolean(),
  criadoEm: z.string(),
});
export type Cliente = z.infer<typeof clienteSchema>;

/** Cliente com os números das compras concluídas (canceladas não contam). */
export const clienteResumoSchema = clienteSchema.extend({
  totalGasto: z.number(),
  qtdCompras: z.number().int(),
  ultimaCompraEm: z.string().nullable(),
});
export type ClienteResumo = z.infer<typeof clienteResumoSchema>;

export const clienteInativoSchema = clienteResumoSchema.extend({
  diasSemComprar: z.number().int(),
});
export type ClienteInativo = z.infer<typeof clienteInativoSchema>;

export const produtoCompradoSchema = z.object({
  produtoId: z.string().uuid(),
  produtoNome: z.string(),
  quantidade: z.number().int(),
  total: z.number(),
});
export type ProdutoComprado = z.infer<typeof produtoCompradoSchema>;

export const clienteDetalheSchema = clienteResumoSchema.extend({
  ticketMedio: z.number(),
  diasSemComprar: z.number().int().nullable(),
  produtosMaisComprados: z.array(produtoCompradoSchema),
  compras: z.array(vendaResumoSchema),
});
export type ClienteDetalhe = z.infer<typeof clienteDetalheSchema>;

export const clienteFiltroSchema = z.object({
  q: z.string().trim().max(80).optional(),
  incluirInativos: z.coerce.boolean().optional(),
});
export type ClienteFiltro = z.infer<typeof clienteFiltroSchema>;

export const DIAS_SUMIDO_PADRAO = 60;
export const clienteInativosFiltroSchema = z.object({
  dias: z.coerce.number().int().min(1).max(3650).default(DIAS_SUMIDO_PADRAO),
});
export type ClienteInativosFiltro = z.infer<typeof clienteInativosFiltroSchema>;
