import { z } from "zod";
import { candidatoProdutoSchema } from "./compras.js";
import { atributosProdutoSchema, fornecedorInputSchema, motivoSchema, produtoInputSchema } from "./schemas.js";
import { UNIDADES } from "./constantes.js";

/** Máximo de itens por nota no leiaute da NF-e. */
export const NFE_MAX_ITENS = 990;
/** Mesmo teto da entrada por lista de compras. */
export const QUANTIDADE_MAXIMA_ENTRADA = 100_000;

export const STATUS_NOTA = ["PENDENTE", "CONFIRMADA", "DESCARTADA"] as const;
export type StatusNota = (typeof STATUS_NOTA)[number];

export const DESTINOS_ITEM_NOTA = ["PENDENTE", "PRODUTO", "NOVO", "IGNORADO"] as const;
export type DestinoItemNota = (typeof DESTINOS_ITEM_NOTA)[number];

/** Como o item achou o produto. Descrição parecida nunca decide: só aparece em `sugestoes`. */
export const METODOS_CASAMENTO = ["APELIDO", "EAN", "CODIGO", "MANUAL"] as const;
export type MetodoCasamento = (typeof METODOS_CASAMENTO)[number];

const ESCALA = 10_000n;
/** Decimal com até 4 casas em inteiro exato (2.5 vira 25000n); null se tiver mais casas ou não for positivo. */
function escalar(v: number): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,4}))?$/.exec(String(v));
  if (!m?.[1]) return null;
  const n = BigInt(m[1]) * ESCALA + BigInt((m[2] ?? "").padEnd(4, "0"));
  return n > 0n ? n : null;
}

/**
 * Quantidade que entra no estoque = quantidade da nota × fator. O estoque só conta unidades inteiras:
 * devolve null quando a conta não fecha em inteiro (ou passa do teto), sem arredondar.
 */
export function quantidadeEmEstoque(quantidadeNota: number, fator: number): number | null {
  const q = escalar(quantidadeNota);
  const f = escalar(fator);
  if (q === null || f === null || (q * f) % (ESCALA * ESCALA) !== 0n) return null;
  const total = Number((q * f) / (ESCALA * ESCALA));
  return total <= QUANTIDADE_MAXIMA_ENTRADA ? total : null;
}

// ─── Entradas ──────────────────────────────────────────────────────────
/** O XML vai como texto no corpo. O tamanho máximo é conferido no servidor (NFE_XML_MAX_KB). */
export const notaImportarSchema = z.object({ xml: z.string().min(1, "O arquivo está vazio") });
export type NotaImportar = z.infer<typeof notaImportarSchema>;

export const fornecedorNotaSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("EXISTENTE"), fornecedorId: z.string().uuid() }),
  z.object({ tipo: z.literal("NOVO"), dados: fornecedorInputSchema }),
]);

export const notaPatchSchema = z
  .object({
    incluirFrete: z.boolean().optional(),
    incluirIpi: z.boolean().optional(),
    incluirSt: z.boolean().optional(),
    fornecedor: fornecedorNotaSchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Informe ao menos um campo para alterar" });
export type NotaPatch = z.infer<typeof notaPatchSchema>;

/** Produto que será criado ao confirmar. Custo e fornecedor vêm da própria nota. */
export const produtoNovoNotaSchema = produtoInputSchema.omit({ custo: true, fornecedorId: true });
export type ProdutoNovoNota = z.infer<typeof produtoNovoNotaSchema>;

export const fatorSchema = z.number().finite().positive("O fator deve ser maior que zero").max(QUANTIDADE_MAXIMA_ENTRADA).multipleOf(0.0001, "Use até 4 casas decimais");

export const itemNotaPatchSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("VINCULAR"), produtoId: z.string().uuid(), fator: fatorSchema }),
  z.object({ acao: z.literal("CRIAR"), produto: produtoNovoNotaSchema, fator: fatorSchema }),
  z.object({ acao: z.literal("IGNORAR"), motivo: motivoSchema }),
  z.object({ acao: z.literal("REABRIR") }),
  /** Aceita a mudança grande de custo que estava na tela; se o valor mudou desde então, é recusado. */
  z.object({ acao: z.literal("CONFERIR_CUSTO"), custo: z.number().nonnegative() }),
]);
export type ItemNotaPatch = z.infer<typeof itemNotaPatchSchema>;

export const notaMotivoSchema = z.object({ motivo: motivoSchema });

// ─── Saídas ────────────────────────────────────────────────────────────
export const CODIGOS_PENDENCIA = ["DESTINO", "FATOR", "QUANTIDADE", "CUSTO", "PRODUTO"] as const;
export const pendenciaNotaSchema = z.object({ codigo: z.enum(CODIGOS_PENDENCIA), mensagem: z.string() });
export type PendenciaNota = z.infer<typeof pendenciaNotaSchema>;

export const itemNotaSchema = z.object({
  nItem: z.number().int(),
  codigoFornecedor: z.string(),
  ean: z.string().nullable(),
  descricao: z.string(),
  ncm: z.string(),
  cfop: z.string(),
  unidade: z.string(),
  quantidade: z.number(),
  valorUnitario: z.number(),
  valorProduto: z.number(),
  valorDesconto: z.number(),
  /** Frete, seguro e outras despesas do item (com o rateio). */
  valorFrete: z.number(),
  valorIpi: z.number(),
  valorSt: z.number(),

  destino: z.enum(DESTINOS_ITEM_NOTA),
  metodo: z.enum(METODOS_CASAMENTO).nullable(),
  produto: z.object({ id: z.string().uuid(), nome: z.string(), saldo: z.number().int(), custo: z.number().nullable(), medida: z.string().nullable() }).nullable(),
  produtoNovo: produtoNovoNotaSchema.nullable(),
  motivoIgnorar: z.string().nullable(),
  fator: z.number(),
  fatorConferido: z.boolean(),
  /** Unidades que entram no estoque; null se a conta não dá número inteiro. */
  quantidadeEstoque: z.number().int().nullable(),
  /** Quanto o item custou, com as parcelas ligadas nos interruptores da nota. */
  custoTotal: z.number(),
  /** Custo por unidade de estoque; null se for zero ou se a quantidade não fecha. */
  custoUnitario: z.number().nullable(),
  /** Custo que o produto passará a ter (junta as linhas do mesmo produto). */
  custoNovo: z.number().nullable(),
  /** Variação sobre o custo de hoje (0,2 = subiu 20 %). */
  variacaoCusto: z.number().nullable(),
  /** Só em nota lançada: custo que o produto tinha antes. */
  custoAnterior: z.number().nullable(),

  pendencias: z.array(pendenciaNotaSchema),
  avisos: z.array(z.string()),
});
export type ItemNota = z.infer<typeof itemNotaSchema>;

/** Ajuda para resolver um item, pedida só quando a linha é aberta. */
export const sugestoesItemNotaSchema = z.object({
  produtos: z.array(candidatoProdutoSchema),
  /** Ponto de partida do formulário de produto novo. */
  novo: z.object({ nome: z.string(), categoria: z.string().nullable(), atributos: atributosProdutoSchema, unidade: z.enum(UNIDADES) }),
});
export type SugestoesItemNota = z.infer<typeof sugestoesItemNotaSchema>;

export const notaResumoSchema = z.object({
  id: z.string().uuid(),
  numero: z.number().int(),
  serie: z.number().int(),
  emitenteNome: z.string(),
  emitenteCnpj: z.string(),
  emitidaEm: z.string(),
  valorTotal: z.number(),
  status: z.enum(STATUS_NOTA),
  qtdItens: z.number().int(),
  criadoEm: z.string(),
  usuarioNome: z.string().nullable(),
  finalizadaEm: z.string().nullable(),
  finalizadaPor: z.string().nullable(),
  motivoFinal: z.string().nullable(),
  /** Número da entrada (compra) gerada. */
  compraNumero: z.number().int().nullable(),
});
export type NotaResumo = z.infer<typeof notaResumoSchema>;

export const notaSchema = notaResumoSchema.extend({
  chaveAcesso: z.string(),
  protocolo: z.string(),
  destinatarioNome: z.string().nullable(),
  destinatarioDocumento: z.string().nullable(),
  destinatarioConferido: z.boolean(),
  incluirFrete: z.boolean(),
  incluirIpi: z.boolean(),
  incluirSt: z.boolean(),
  totais: z.object({ produtos: z.number(), desconto: z.number(), frete: z.number(), ipi: z.number(), st: z.number() }),
  fornecedor: z.object({ id: z.string().uuid(), nome: z.string() }).nullable(),
  fornecedorNovo: fornecedorInputSchema.nullable(),
  /** Cadastro que parece ser o emitente (mesmo nome ou mesma empresa com outra filial). */
  fornecedorSugeridoId: z.string().uuid().nullable(),
  /** O que falta na nota em si (fora dos itens). */
  pendencias: z.array(z.string()),
  avisos: z.array(z.string()),
  motivoSugerido: z.string(),
  itens: z.array(itemNotaSchema),
});
export type Nota = z.infer<typeof notaSchema>;
