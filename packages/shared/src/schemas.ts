import { z } from "zod";
import { listaLimitada, registroLimitado } from "./limites.js";
import {
  MOTIVO_MAX_CHARS,
  MOTIVO_MIN_CHARS,
  PAPEIS,
  TIPOS_MOVIMENTO,
  TIPOS_MOVIMENTO_MANUAL,
  UNIDADES,
  VEICULOS,
  type TipoMovimento,
} from "./constantes.js";

/** Motivo obrigatório em toda ação que altera dados (regra do negócio). */
export const motivoSchema = z
  .string({ required_error: "Informe o motivo" })
  .trim()
  .min(MOTIVO_MIN_CHARS, `Motivo deve ter ao menos ${MOTIVO_MIN_CHARS} caracteres`)
  .max(MOTIVO_MAX_CHARS);

/** Nome de categoria: não vazio, sem espaços nas pontas. A existência é validada contra o banco no service. */
export const categoriaNomeSchema = z.string().trim().min(2, "Informe o nome da categoria").max(60);

// ─── Valores dos atributos de um produto ───────────────────────────────
/** Valor de um atributo: número, texto, ou null (= sem valor; na entrada remove o atributo). */
export const valorAtributoSchema = z.union([z.string().max(200), z.number(), z.null()]);
export type ValorAtributo = z.infer<typeof valorAtributoSchema>;

/** chave do atributo → valor. Na saída (API) só aparecem as chaves que têm valor. */
export const atributosProdutoSchema = registroLimitado(valorAtributoSchema, { max: 200, chaveMax: 100 });
export type AtributosProduto = z.infer<typeof atributosProdutoSchema>;

/**
 * Característica que não serve para o produto (ex.: 185 R14 não tem perfil). Não é um valor gravado em `atributos`:
 * no produto a chave vai em `atributosNa`; no lote, este objeto ocupa o lugar do valor em `de`/`para`.
 */
export const NAO_SE_APLICA = { naoSeAplica: true } as const;
export type NaoSeAplica = typeof NAO_SE_APLICA;
const valorOuNaSchema = z.union([valorAtributoSchema, z.object({ naoSeAplica: z.literal(true) }).strict()]);
export type ValorOuNa = ValorAtributo | NaoSeAplica;
export const ehNaoSeAplica = (v: ValorOuNa | undefined): v is NaoSeAplica => typeof v === "object" && v !== null;

const dinheiro = z.number().finite().min(0).max(1_000_000).multipleOf(0.01);
const nomeProduto = z.string().trim().min(2).max(120);

// ─── Auth ──────────────────────────────────────────────────────────────
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  senha: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const SENHA_MIN_CHARS = 12;
const SENHA_MAX_BYTES = 72;
const SENHA_SIMBOLOS_MINIMOS = 5;

/** Regra única para senha NOVA. Quem já tem senha continua entrando com ela. */
export const senhaNovaSchema = z
  .string()
  .min(SENHA_MIN_CHARS, `A senha deve ter ao menos ${SENHA_MIN_CHARS} caracteres`)
  // O bcrypt ignora o que passa de 72 bytes: recusar é melhor do que cortar calado.
  .refine((s) => new TextEncoder().encode(s).length <= SENHA_MAX_BYTES, "A senha é longa demais: use uma frase mais curta")
  .refine((s) => new Set(s).size >= SENHA_SIMBOLOS_MINIMOS, "A senha repete demais os mesmos caracteres");

/** Troca obrigatória do primeiro acesso. */
export const primeiraSenhaSchema = z.object({ senha: senhaNovaSchema });
export type PrimeiraSenhaInput = z.infer<typeof primeiraSenhaSchema>;

/** Códigos de erro (HTTP 403) de quem ainda está com a senha provisória. */
export const CODIGOS_SENHA = { provisoria: "SENHA_PROVISORIA", expirada: "SENHA_PROVISORIA_EXPIRADA" } as const;

export const usuarioSessaoSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  papel: z.enum(PAPEIS),
  /** true = ainda precisa criar a senha definitiva; até lá a API recusa todo o resto. */
  senhaProvisoria: z.boolean(),
});
export type UsuarioSessao = z.infer<typeof usuarioSessaoSchema>;

export const loginRespostaSchema = z.object({
  accessToken: z.string(),
  usuario: usuarioSessaoSchema,
});
export type LoginResposta = z.infer<typeof loginRespostaSchema>;

// ─── Fornecedor ────────────────────────────────────────────────────────
export const fornecedorInputSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  contato: z.string().trim().max(200).nullable().default(null),
  prazoReposicaoDias: z.number().int().min(0).max(120).default(7),
});
export type FornecedorInput = z.infer<typeof fornecedorInputSchema>;

export const fornecedorSchema = fornecedorInputSchema.extend({
  id: z.string().uuid(),
  ativo: z.boolean(),
});
export type Fornecedor = z.infer<typeof fornecedorSchema>;

// ─── Produto ───────────────────────────────────────────────────────────
export const produtoInputSchema = z.object({
  codigo: z.string().trim().min(1).max(30).nullable().default(null),
  nome: nomeProduto,
  /** Nome de uma categoria existente (validado contra o banco). */
  categoria: categoriaNomeSchema,
  /** Valores dos atributos da categoria (chave → valor). Em PATCH, substitui o conjunto inteiro. */
  atributos: atributosProdutoSchema.default({}),
  /** Chaves dos atributos marcados como "não se aplica". Em PATCH, substitui o conjunto inteiro. */
  atributosNa: listaLimitada(z.string().min(1).max(100), { max: 200 }).default([]),
  veiculo: z.enum(VEICULOS).nullable().default(null),
  unidade: z.enum(UNIDADES).default("un"),
  fornecedorId: z.string().uuid().nullable().default(null),
  custo: dinheiro.nullable().default(null),
  precoTabela: dinheiro.nullable().default(null),
  estoqueMinimo: z.number().int().min(0).max(10_000).default(0),
});
export type ProdutoInput = z.infer<typeof produtoInputSchema>;

/** Edição parcial: qualquer alteração exige motivo (vai para a auditoria). */
export const produtoPatchSchema = produtoInputSchema
  .partial()
  .extend({ motivo: motivoSchema })
  .refine((v) => Object.keys(v).some((k) => k !== "motivo"), {
    message: "Informe ao menos um campo para alterar",
  });
export type ProdutoPatch = z.infer<typeof produtoPatchSchema>;

/** Produtos por pedido na alteração em lote. */
export const LOTE_PRODUTOS_MAX = 200;

/** `de` é o valor que a pessoa viu: se o produto já tem outro, alguém mudou antes e o pedido é recusado. */
const mudanca = <T extends z.ZodTypeAny>(valor: T) => z.object({ de: valor, para: valor });

/** Alterações de um produto no lote. Em `atributos` vão só as chaves alteradas (as outras ficam como estão); `para: null` limpa e `para: NAO_SE_APLICA` dispensa. */
export const produtoLoteItemSchema = z
  .object({
    id: z.string().uuid(),
    custo: mudanca(dinheiro.nullable()).optional(),
    precoTabela: mudanca(dinheiro.nullable()).optional(),
    estoqueMinimo: mudanca(produtoInputSchema.shape.estoqueMinimo.removeDefault()).optional(),
    atributos: registroLimitado(mudanca(valorOuNaSchema), { max: 200, chaveMax: 100 }).optional(),
  })
  .refine((v) => v.custo ?? v.precoTabela ?? v.estoqueMinimo ?? Object.keys(v.atributos ?? {}).length > 0, { message: "Informe ao menos um campo para alterar" });
export type ProdutoLoteItem = z.infer<typeof produtoLoteItemSchema>;

/** Vários produtos com UM motivo: ou todos são gravados, ou nenhum. */
export const produtoLoteSchema = z
  .object({ motivo: motivoSchema, itens: listaLimitada(produtoLoteItemSchema, { min: 1, max: LOTE_PRODUTOS_MAX }) })
  .refine((v) => new Set(v.itens.map((i) => i.id)).size === v.itens.length, { message: "Produto repetido no pedido", path: ["itens"] });
export type ProdutoLote = z.infer<typeof produtoLoteSchema>;

export const produtoLoteRespostaSchema = z.object({ atualizados: z.number().int() });
export type ProdutoLoteResposta = z.infer<typeof produtoLoteRespostaSchema>;

/**
 * `detalhes` do erro do lote. `campo`: custo, precoTabela, estoqueMinimo ou `attr:<chave>`; null = o produto todo.
 * Conflito (409): `atual` é o valor gravado agora. Valor inválido (422): `mensagem` diz o problema.
 */
export const produtoLoteDetalhesSchema = z.object({
  conflitos: z.array(z.object({ id: z.string(), nome: z.string(), campo: z.string(), atual: valorOuNaSchema })).optional(),
  invalidos: z.array(z.object({ id: z.string(), campo: z.string().nullable(), mensagem: z.string() })).optional(),
});
export type ProdutoLoteDetalhes = z.infer<typeof produtoLoteDetalhesSchema>;

export const produtoSchema = produtoInputSchema.extend({
  id: z.string().uuid(),
  categoriaId: z.string().uuid(),
  /** Medida de pneu ("175/70 R13") montada de largura/perfil/aro; null se não houver. */
  medida: z.string().nullable(),
  ativo: z.boolean(),
  saldo: z.number().int(),
  /** Margem = (preço − custo) / preço; null se faltar preço ou custo. Para o funcionário, custo e margem são sempre null. */
  margem: z.number().nullable(),
  /** Dados que faltam para o produto poder ser vendido/analisado. */
  pendencias: z.array(z.enum(["CUSTO", "PRECO"])),
});
export type Produto = z.infer<typeof produtoSchema>;

export const produtoFiltroSchema = z.object({
  q: z.string().trim().max(80).optional(),
  categoria: categoriaNomeSchema.optional(),
  abaixoMinimo: z.coerce.boolean().optional(),
  incluirInativos: z.coerce.boolean().optional(),
});
export type ProdutoFiltro = z.infer<typeof produtoFiltroSchema>;

// ─── Movimento de estoque ──────────────────────────────────────────────
/** Sinal aceito da quantidade (delta) por tipo de movimento. */
export function sinalPermitido(tipo: TipoMovimento, quantidade: number): boolean {
  if (quantidade === 0 || !Number.isInteger(quantidade)) return false;
  switch (tipo) {
    case "COMPRA":
    case "INVENTARIO":
      return quantidade > 0;
    case "VENDA":
    case "PERDA":
      return quantidade < 0;
    case "AJUSTE":
      return true;
  }
}

/** Item do lançamento MANUAL. Venda, compra e nota fiscal gravam pelos próprios services, não por aqui. */
export const movimentoItemSchema = z
  .object({
    produtoId: z.string().uuid(),
    tipo: z.enum(TIPOS_MOVIMENTO_MANUAL),
    /** Delta com sinal: entrada positiva, saída negativa. */
    quantidade: z.number().int().min(-100_000).max(100_000),
    /** Custo pago; só existe na COMPRA. */
    precoUnitario: dinheiro.nullable().default(null),
  })
  .refine((v) => sinalPermitido(v.tipo, v.quantidade), {
    message: "Quantidade inválida para o tipo de movimento",
    path: ["quantidade"],
  })
  .refine((v) => v.tipo === "COMPRA" || v.precoUnitario === null, {
    message: "Só a entrada por compra aceita custo",
    path: ["precoUnitario"],
  });
export type MovimentoItem = z.infer<typeof movimentoItemSchema>;

/** Um lançamento = N itens com UM motivo comum (base da entrada por lista de compras). */
export const movimentoLoteSchema = z.object({
  motivo: motivoSchema,
  itens: listaLimitada(movimentoItemSchema, { min: 1, max: 200 }),
});
export type MovimentoLote = z.infer<typeof movimentoLoteSchema>;

export const movimentoSchema = z.object({
  id: z.string(),
  produtoId: z.string().uuid(),
  tipo: z.enum(TIPOS_MOVIMENTO),
  quantidade: z.number().int(),
  precoUnitario: z.number().nullable(),
  motivo: z.string(),
  usuarioNome: z.string().nullable(),
  origem: z.string(),
  criadoEm: z.string(),
});
export type Movimento = z.infer<typeof movimentoSchema>;

export const erroApiSchema = z.object({
  erro: z.object({
    codigo: z.string(),
    mensagem: z.string(),
    detalhes: z.unknown().optional(),
  }),
});
export type ErroApi = z.infer<typeof erroApiSchema>;
