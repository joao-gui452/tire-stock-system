import { z } from "zod";
import { motivoSchema, produtoInputSchema } from "./schemas.js";

/** Teto do fator, também quando junções seguidas se multiplicam (igual ao CHECK do banco). */
export const FATOR_JUNCAO_MAX = 1000;
export const CONTAGEM_MAX = 100_000;

const contagem = z.number().int().min(0).max(CONTAGEM_MAX);
/** Estoque que a pessoa viu ao contar (pode ser negativo): se mudou depois, a contagem não vale mais e o pedido é recusado. */
const estoqueVisto = z.number().int();

/** Juntar o cadastro `saiId` ao da rota, que fica. */
export const juntarProdutosSchema = z.object({
  saiId: z.string().uuid(),
  /** Quantas unidades do que fica valem UMA do que sai (caixa com 12 = 12). */
  fator: z.number().int().min(1).max(FATOR_JUNCAO_MAX),
  /** Total contado na prateleira, na unidade do que fica. Nunca é a soma dos dois. */
  quantidadeContada: contagem,
  estoqueVisto: z.object({ fica: estoqueVisto, sai: estoqueVisto }),
  /** Preço novo do que fica; ausente = continua o dele. */
  precoTabela: produtoInputSchema.shape.precoTabela.removeDefault().unwrap().optional(),
  motivo: motivoSchema,
});
export type JuntarProdutos = z.infer<typeof juntarProdutosSchema>;

/** Desfazer a junção do cadastro da rota (o que tinha saído). Os dois são contados de novo. */
export const desfazerJuncaoSchema = z.object({
  contada: z.object({ fica: contagem, sai: contagem }),
  /** Estoque de quem ficou, na tela, na hora da contagem. */
  estoqueVisto,
  motivo: motivoSchema,
});
export type DesfazerJuncao = z.infer<typeof desfazerJuncaoSchema>;

/** `avisos`: o que não pôde voltar ao que era (ex.: o código já está em outro produto). */
export const desfazerJuncaoRespostaSchema = z.object({ avisos: z.array(z.string()) });
export type DesfazerJuncaoResposta = z.infer<typeof desfazerJuncaoRespostaSchema>;

const juntadoSchema = z.object({ id: z.string().uuid(), nome: z.string(), fator: z.number().int() });

export const juncaoProdutoSchema = z.object({
  /** Última venda que conta para este produto, inclusive as dos cadastros juntados a ele. */
  ultimaVendaEm: z.string().nullable(),
  /** Para onde este cadastro foi; null se não foi juntado a outro. */
  destino: juntadoSchema.extend({ saldo: z.number().int(), nomeOriginal: z.string(), juntadoEm: z.string() }).nullable(),
  /** Cadastros que foram juntados a este. */
  recebidos: z.array(juntadoSchema),
});
export type JuncaoProduto = z.infer<typeof juncaoProdutoSchema>;
