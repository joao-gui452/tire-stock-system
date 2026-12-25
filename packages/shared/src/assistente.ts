import { z } from "zod";
import { listaLimitada } from "./limites.js";
import { motivoSchema } from "./schemas.js";

/**
 * Assistente de IA. Regra de ouro: a IA NUNCA grava. Ela só PROPÕE; quem confirma é o usuário,
 * e a confirmação executa os mesmos serviços/rotas com as permissões DO USUÁRIO.
 */

export const TIPOS_PROPOSTA = ["LANCAR_COMPRA", "AJUSTAR_ESTOQUE", "ALTERAR_PRECO"] as const;
export type TipoProposta = (typeof TIPOS_PROPOSTA)[number];

export const STATUS_PROPOSTA = ["PENDENTE", "CONFIRMADA", "RECUSADA", "EXPIRADA"] as const;

export const payloadPropostaSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("LANCAR_COMPRA"),
    motivo: motivoSchema,
    fornecedorId: z.string().uuid().nullable(),
    itens: listaLimitada(z.object({ produtoId: z.string().uuid(), quantidade: z.number().int().min(1), custoUnitario: z.number().min(0).nullable() }), { min: 1, max: 100 }),
  }),
  z.object({
    tipo: z.literal("AJUSTAR_ESTOQUE"),
    motivo: motivoSchema,
    produtoId: z.string().uuid(),
    /** Delta com sinal (positivo entra, negativo sai). */
    quantidade: z.number().int().refine((n) => n !== 0),
  }),
  z.object({
    tipo: z.literal("ALTERAR_PRECO"),
    motivo: motivoSchema,
    produtoId: z.string().uuid(),
    precoTabela: z.number().min(0).max(1_000_000),
  }),
]);
export type PayloadProposta = z.infer<typeof payloadPropostaSchema>;

export const propostaSchema = z.object({
  id: z.string().uuid(),
  tipo: z.enum(TIPOS_PROPOSTA),
  titulo: z.string(),
  /** Texto curto e legível do que vai acontecer se o usuário confirmar. */
  resumo: z.string(),
  payload: payloadPropostaSchema,
  status: z.enum(STATUS_PROPOSTA),
  criadaEm: z.string(),
});
export type Proposta = z.infer<typeof propostaSchema>;

export const mensagemInputSchema = z.object({
  conversaId: z.string().uuid().nullable().default(null),
  texto: z.string().trim().min(1).max(4000),
  /** Foto (ex.: nota de compra) em base64, sem prefixo data:. Opcional. */
  imagemBase64: z.string().max(8_000_000).nullable().default(null),
  imagemTipo: z.enum(["image/jpeg", "image/png", "image/webp"]).nullable().default(null),
});
export type MensagemInput = z.infer<typeof mensagemInputSchema>;

export const mensagemRespostaSchema = z.object({
  conversaId: z.string().uuid(),
  resposta: z.string(),
  propostas: z.array(propostaSchema),
});
export type MensagemResposta = z.infer<typeof mensagemRespostaSchema>;

export const assistenteStatusSchema = z.object({
  ativo: z.boolean(),
  /** Quando inativo: por quê (ex.: chave da API não configurada). */
  motivo: z.string().nullable(),
  /** Gasto estimado hoje vs. limite diário, em dólares. */
  gastoHojeUsd: z.number(),
  limiteDiarioUsd: z.number(),
});
export type AssistenteStatus = z.infer<typeof assistenteStatusSchema>;

export const resumoDiarioSchema = z.object({
  geradoEm: z.string(),
  texto: z.string(),
  alertas: z.array(z.object({ nivel: z.enum(["INFO", "ATENCAO", "CRITICO"]), texto: z.string() })),
});
export type ResumoDiario = z.infer<typeof resumoDiarioSchema>;
