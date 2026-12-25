import { z } from "zod";
import { listaLimitada } from "./limites.js";
import { motivoSchema } from "./schemas.js";

const dinheiro = z.number().finite().min(0).max(1_000_000).multipleOf(0.01);

// ─── Interpretação da lista colada (sem gravar nada) ───────────────────
export const compraInterpretarSchema = z.object({
  texto: z.string().trim().min(1, "Cole a lista de compras").max(5000),
});
export type CompraInterpretar = z.infer<typeof compraInterpretarSchema>;

export const candidatoProdutoSchema = z.object({
  produtoId: z.string().uuid(),
  nome: z.string(),
  /** 0..1 — quão bem o produto casa com o texto da linha. */
  score: z.number().min(0).max(1),
  saldo: z.number().int(),
  custo: z.number().nullable(),
});
export type CandidatoProduto = z.infer<typeof candidatoProdutoSchema>;

export const STATUS_LINHA_COMPRA = ["RESOLVIDA", "AMBIGUA", "NAO_ENCONTRADA"] as const;
export type StatusLinhaCompra = (typeof STATUS_LINHA_COMPRA)[number];

export const linhaInterpretadaSchema = z.object({
  /** Número da linha no texto colado (1 = primeira). */
  linha: z.number().int().min(1),
  textoOriginal: z.string(),
  /** Trecho que sobrou para procurar o produto (sem quantidade/custo). */
  termo: z.string(),
  quantidade: z.number().int().min(1),
  /** true quando o texto não trazia quantidade e foi assumido 1. */
  quantidadeAssumida: z.boolean(),
  custoUnitario: z.number().nullable(),
  status: z.enum(STATUS_LINHA_COMPRA),
  melhor: candidatoProdutoSchema.nullable(),
  alternativas: z.array(candidatoProdutoSchema),
});
export type LinhaInterpretada = z.infer<typeof linhaInterpretadaSchema>;

export const compraPreviaSchema = z.object({ linhas: z.array(linhaInterpretadaSchema) });
export type CompraPrevia = z.infer<typeof compraPreviaSchema>;

// ─── Confirmação (grava) ───────────────────────────────────────────────
export const compraItemInputSchema = z.object({
  produtoId: z.string().uuid(),
  quantidade: z.number().int().min(1).max(100_000),
  /** Custo unitário pago. Se diferir do custo do produto, só o DONO pode confirmar (atualiza o custo). */
  custoUnitario: dinheiro.nullable().default(null),
});
export type CompraItemInput = z.infer<typeof compraItemInputSchema>;

export const compraConfirmarSchema = z
  .object({
    motivo: motivoSchema,
    fornecedorId: z.string().uuid().nullable().default(null),
    textoOriginal: z.string().max(5000).nullable().default(null),
    itens: listaLimitada(compraItemInputSchema, { min: 1, max: 200 }),
  })
  .refine((v) => new Set(v.itens.map((i) => i.produtoId)).size === v.itens.length, {
    message: "Há produtos repetidos na lista: junte as quantidades",
    path: ["itens"],
  });
export type CompraConfirmar = z.infer<typeof compraConfirmarSchema>;

export const compraItemSchema = z.object({
  produtoId: z.string().uuid(),
  produtoNome: z.string(),
  quantidade: z.number().int(),
  custoUnitario: z.number().nullable(),
  /** Custo que o produto tinha antes desta compra (null se não tinha). */
  custoAnterior: z.number().nullable(),
});
export type CompraItem = z.infer<typeof compraItemSchema>;

export const compraResumoSchema = z.object({
  id: z.string().uuid(),
  numero: z.number().int(),
  criadoEm: z.string(),
  usuarioNome: z.string().nullable(),
  fornecedorNome: z.string().nullable(),
  motivo: z.string(),
  qtdItens: z.number().int(),
  totalUnidades: z.number().int(),
  /** Soma de quantidade × custo dos itens que têm custo informado; null para quem não pode ver (funcionário). */
  valorTotal: z.number().nullable(),
});
export type CompraResumo = z.infer<typeof compraResumoSchema>;

export const compraSchema = compraResumoSchema.extend({
  textoOriginal: z.string().nullable(),
  itens: z.array(compraItemSchema),
});
export type Compra = z.infer<typeof compraSchema>;
