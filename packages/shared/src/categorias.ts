import { z } from "zod";
import { listaLimitada } from "./limites.js";
import { categoriaNomeSchema, motivoSchema } from "./schemas.js";

/** Categorias criadas na migration 007 (seed/fallback). As categorias reais vêm de `GET /categorias`. */
export const CATEGORIAS_PADRAO = ["Pneu", "Pneu remold", "Câmara de ar", "Bateria", "Óleo", "Roda", "Outros"] as const;

export type CategoriaPadrao = (typeof CATEGORIAS_PADRAO)[number];

export const TIPOS_ATRIBUTO = ["texto", "numero", "lista"] as const;
export type TipoAtributo = (typeof TIPOS_ATRIBUTO)[number];

const ATRIBUTO_NUMERO_MAX = 1_000_000;
const ATRIBUTO_TEXTO_MAX = 80;

// ─── Definição dos atributos de uma categoria ──────────────────────────
export const atributoChaveSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, "A chave deve começar com letra minúscula e ter só letras minúsculas, números e _");

const rotuloSchema = z.string().trim().min(1, "Informe o rótulo").max(40);
const opcoesSchema = listaLimitada(z.string().trim().min(1).max(40), { min: 1, max: 50, mensagemMin: "Informe ao menos uma opção" });
const sufixoSchema = z.string().max(12).nullable();

export const categoriaAtributoSchema = z.object({
  id: z.string().uuid(),
  /** Identificador estável: é a chave em `produto.atributos` e nunca muda. */
  chave: z.string(),
  rotulo: z.string(),
  tipo: z.enum(TIPOS_ATRIBUTO),
  /** Só para tipo "lista". */
  opcoes: z.array(z.string()).nullable(),
  /** Unidade mostrada junto do valor (ex.: " A", '"', " mm"). */
  sufixo: z.string().nullable(),
  obrigatorio: z.boolean(),
  /** false = opcional: aparece no cadastro e na tabela, mas não conta como cadastro incompleto. */
  cobrar: z.boolean(),
  ordem: z.number().int(),
  /** Atributo oculto não aceita valor novo nem aparece como coluna; os valores já gravados são mantidos. */
  ativo: z.boolean(),
});
export type CategoriaAtributo = z.infer<typeof categoriaAtributoSchema>;

export const MENSAGEM_OPCIONAL_OBRIGATORIO = "Uma característica opcional não pode ter preenchimento obrigatório";

/** Novo atributo (criação da categoria ou adição em `PATCH /categorias/:id`). */
export const atributoEntradaSchema = z
  .object({
    chave: atributoChaveSchema,
    rotulo: rotuloSchema,
    tipo: z.enum(TIPOS_ATRIBUTO),
    opcoes: opcoesSchema.nullable().default(null),
    sufixo: sufixoSchema.default(null),
    obrigatorio: z.boolean().default(false),
    cobrar: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.obrigatorio && !v.cobrar) ctx.addIssue({ code: "custom", path: ["obrigatorio"], message: MENSAGEM_OPCIONAL_OBRIGATORIO });
    if (v.tipo === "lista" && v.opcoes === null) {
      ctx.addIssue({ code: "custom", path: ["opcoes"], message: "Atributo do tipo lista precisa de opções" });
    }
    if (v.tipo !== "lista" && v.opcoes !== null) {
      ctx.addIssue({ code: "custom", path: ["opcoes"], message: "Só atributos do tipo lista têm opções" });
    }
  });
export type AtributoEntrada = z.infer<typeof atributoEntradaSchema>;

/** Edição de um atributo existente, identificado pela `chave`. Chave e tipo não mudam. */
export const atributoEdicaoSchema = z
  .object({
    chave: atributoChaveSchema,
    rotulo: rotuloSchema.optional(),
    opcoes: opcoesSchema.optional(),
    sufixo: sufixoSchema.optional(),
    obrigatorio: z.boolean().optional(),
    cobrar: z.boolean().optional(),
    ordem: z.number().int().min(0).max(1000).optional(),
    ativo: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).some((k) => k !== "chave"), { message: "Informe ao menos um campo para alterar" });
export type AtributoEdicao = z.infer<typeof atributoEdicaoSchema>;

// ─── Categoria ─────────────────────────────────────────────────────────
export const categoriaSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  /** Categorias com o mesmo grupo aparecem na mesma aba (ex.: "Pneu" e "Pneu remold" em "Pneus"). */
  grupo: z.string().nullable(),
  ordem: z.number().int(),
  ativa: z.boolean(),
  /** Produtos ativos e inativos nesta categoria (categoria com produtos não pode ser apagada). */
  totalProdutos: z.number().int(),
  /** Ordenados por `ordem`. */
  atributos: z.array(categoriaAtributoSchema),
});
export type Categoria = z.infer<typeof categoriaSchema>;

export const categoriaInputSchema = z
  .object({
    nome: categoriaNomeSchema,
    grupo: z.string().trim().min(2).max(60).nullable().default(null),
    atributos: listaLimitada(atributoEntradaSchema, { max: 30 }).default([]),
    motivo: motivoSchema,
  })
  .superRefine((v, ctx) => {
    const vistas = new Set<string>();
    v.atributos.forEach((a, i) => {
      if (vistas.has(a.chave)) ctx.addIssue({ code: "custom", path: ["atributos", i, "chave"], message: `Chave repetida: ${a.chave}` });
      vistas.add(a.chave);
    });
  });
export type CategoriaInput = z.infer<typeof categoriaInputSchema>;

export const categoriaPatchSchema = z
  .object({
    nome: categoriaNomeSchema.optional(),
    grupo: z.string().trim().min(2).max(60).nullable().optional(),
    ordem: z.number().int().min(0).max(1000).optional(),
    ativa: z.boolean().optional(),
    /** Atributos novos (chave ainda inexistente na categoria). */
    novosAtributos: listaLimitada(atributoEntradaSchema, { max: 30 }).optional(),
    /** Alterações em atributos existentes (rótulo, opções, ordem, ocultar/exibir…). */
    atributos: listaLimitada(atributoEdicaoSchema, { max: 30 }).optional(),
    motivo: motivoSchema,
  })
  .refine((v) => Object.keys(v).some((k) => k !== "motivo"), { message: "Informe ao menos um campo para alterar" });
export type CategoriaPatch = z.infer<typeof categoriaPatchSchema>;

// ─── Validação dos atributos de um produto contra a categoria ──────────
type DefinicaoValidavel = Pick<CategoriaAtributo, "chave" | "rotulo" | "tipo" | "opcoes" | "obrigatorio" | "ativo">;

export interface ResultadoValidacaoAtributos {
  /** Valores válidos, só das chaves com valor (null/"" removem). */
  valores: Record<string, string | number>;
  /** Chaves válidas marcadas como "não se aplica", sem repetir. */
  naoSeAplica: string[];
  /** Mensagens em português, uma por problema. */
  erros: string[];
}

/**
 * Confere `atributos` contra as definições da categoria: chave existente e ativa, tipo número,
 * opção válida na lista, texto não vazio e, se `exigirObrigatorios`, atributos obrigatórios presentes ou marcados
 * em `naoSeAplica`. A mesma chave não pode ter valor e a marca.
 * Função pura: o backend a usa e transforma `erros` em ErroAplicacao; a tela pode usá-la para avisar antes.
 */
export function validarAtributosProduto(
  definicoes: readonly DefinicaoValidavel[],
  atributos: Readonly<Record<string, string | number | null>>,
  opcoes: { categoria: string; exigirObrigatorios: boolean; naoSeAplica?: readonly string[] },
): ResultadoValidacaoAtributos {
  const erros: string[] = [];
  const valores: Record<string, string | number> = {};
  const ativas = new Map(definicoes.filter((d) => d.ativo).map((d) => [d.chave, d]));

  const naoExiste = (chave: string): string => `O atributo "${chave}" não existe na categoria "${opcoes.categoria}"`;

  for (const [chave, bruto] of Object.entries(atributos)) {
    const def = ativas.get(chave);
    if (!def) {
      erros.push(naoExiste(chave));
      continue;
    }
    const valor = typeof bruto === "string" ? bruto.trim() : bruto;
    if (valor === null || valor === "") continue;
    if (def.tipo === "numero") {
      if (typeof valor !== "number" || !Number.isFinite(valor)) erros.push(`${def.rotulo} deve ser um número`);
      else if (valor < 0 || valor > ATRIBUTO_NUMERO_MAX) erros.push(`${def.rotulo} deve estar entre 0 e ${ATRIBUTO_NUMERO_MAX}`);
      else valores[chave] = valor;
    } else if (typeof valor !== "string") {
      erros.push(`${def.rotulo} deve ser um texto`);
    } else if (def.tipo === "lista") {
      if (!(def.opcoes ?? []).includes(valor)) erros.push(`${def.rotulo}: "${valor}" não é uma opção válida (${(def.opcoes ?? []).join(", ")})`);
      else valores[chave] = valor;
    } else if (valor.length > ATRIBUTO_TEXTO_MAX) {
      erros.push(`${def.rotulo} deve ter no máximo ${ATRIBUTO_TEXTO_MAX} caracteres`);
    } else {
      valores[chave] = valor;
    }
  }

  const naoSeAplica = [...new Set(opcoes.naoSeAplica ?? [])].filter((chave) => {
    const def = ativas.get(chave);
    if (!def) erros.push(naoExiste(chave));
    else if (valores[chave] !== undefined) erros.push(`${def.rotulo} está com valor: apague o valor antes de marcar "Não se aplica"`);
    else return true;
    return false;
  });

  if (opcoes.exigirObrigatorios) {
    for (const def of ativas.values()) {
      if (def.obrigatorio && valores[def.chave] === undefined && !naoSeAplica.includes(def.chave) && !erros.some((e) => e.startsWith(def.rotulo))) {
        erros.push(`${def.rotulo} é obrigatório para a categoria "${opcoes.categoria}"`);
      }
    }
  }
  return { valores, naoSeAplica, erros };
}
