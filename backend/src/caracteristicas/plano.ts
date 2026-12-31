import { z } from "zod";
import { atributoChaveSchema, atributoEntradaSchema, categoriaInputSchema, categoriaNomeSchema, listaLimitada, motivoSchema, produtoInputSchema, registroLimitado } from "@borracharia/shared";

/** Formato do plano de características (docs/CARACTERISTICAS.md, "Comando de aplicação"). O arquivo é dado da loja: nunca vai para o git. */

export const LEVAS = ["A", "B"] as const;
export type Leva = (typeof LEVAS)[number];

const ITENS_MAX = 5000;
const mudanca = <D extends z.ZodTypeAny, P extends z.ZodTypeAny>(de: D, para: P) => z.object({ de, para }).strict();

const valorSchema = z.custom<string | number | null>(
  (v) => v === null || typeof v === "string" || (typeof v === "number" && Number.isFinite(v)),
  "deve ser texto, número ou null",
);
const chavesSchema = listaLimitada(z.string().min(1).max(100), { max: 200 });
/** `de` aceita qualquer texto: é o que está no banco, mesmo que hoje não passasse na validação. */
const { nome, codigo } = produtoInputSchema.shape;

const camposA = z
  .object({
    categoria: mudanca(z.string(), categoriaNomeSchema).optional(),
    codigo: mudanca(z.string().nullable(), codigo.removeDefault()).optional(),
    atributos: registroLimitado(mudanca(valorSchema, valorSchema), { max: 200, chaveMax: 100 }).optional(),
    atributos_na: mudanca(chavesSchema, chavesSchema).optional(),
  })
  .strict()
  .refine((c) => Object.keys(c).length > 0, "sem nenhum campo para mudar");
const camposB = z.object({ nome: mudanca(z.string(), nome) }).strict();

const levaSchema = <T extends z.ZodTypeAny>(campos: T) =>
  z.object({ motivo: motivoSchema, itens: listaLimitada(z.object({ id: z.string().uuid("não é um id válido"), produto: z.string().min(1), campos }), { max: ITENS_MAX }) });

const categoriaNovaSchema = z
  .object({ nome: categoriaNomeSchema, grupo: z.string().trim().min(2).max(60).nullable().default(null), atributos: listaLimitada(atributoEntradaSchema, { max: 30 }) })
  .superRefine((v, ctx) => {
    for (const i of categoriaInputSchema.safeParse({ ...v, motivo: "conferência" }).error?.issues ?? []) ctx.addIssue(i);
  });

const planoSchema = z
  .object({
    versao: z.literal(1),
    categorias: z
      .object({
        novas: listaLimitada(categoriaNovaSchema, { max: 50 }).default([]),
        ajustes: listaLimitada(
          z.object({
            categoria: categoriaNomeSchema,
            novosAtributos: listaLimitada(atributoEntradaSchema, { max: 30 }).default([]),
            /** Usado pelo plano inverso: característica não se apaga, se oculta. */
            ocultarAtributos: listaLimitada(atributoChaveSchema, { max: 30 }).default([]),
          }).strict(),
          { max: 100 },
        ).default([]),
        /** Usado pelo plano inverso: apaga a categoria que ficou vazia ou oculta a que ganhou outros produtos. */
        remover: listaLimitada(categoriaNomeSchema, { max: 50 }).default([]),
      })
      .strict()
      .default({}),
    levaA: levaSchema(camposA).optional(),
    levaB: levaSchema(camposB).optional(),
    levaC: z.object({ aplicar: z.literal(false), itens: z.array(z.object({ id: z.string(), camposFora: z.array(z.string()).default([]) })).default([]) }).optional(),
  })
  .superRefine((plano, ctx) => {
    const espera = new Map((plano.levaC?.itens ?? []).map((i) => [i.id, i.camposFora]));
    for (const chave of ["levaA", "levaB"] as const) {
      const vistos = new Set<string>();
      plano[chave]?.itens.forEach((item, i) => {
        const erro = (campo: string[], message: string) => ctx.addIssue({ code: "custom", path: [chave, "itens", i, ...campo], message });
        if (vistos.has(item.id)) erro(["id"], "o mesmo produto aparece duas vezes nesta leva");
        vistos.add(item.id);
        // A leva C espera resposta do dono: o que está nela não pode entrar escondido nas outras.
        for (const campo of camposDoItem(item.campos)) {
          if ((espera.get(item.id) ?? []).includes(campo)) erro(["campos", ...campo.split(".")], "este campo está na leva C, que espera confirmação e nunca é aplicada");
        }
      });
    }
  });

export type Plano = z.infer<typeof planoSchema>;
export type PlanoEntrada = z.input<typeof planoSchema>;
export type Valor = string | number | null;
/** Os campos das duas levas juntos: quem aplica não precisa saber de qual delas veio. */
export type Campos = Partial<z.infer<typeof camposA> & z.infer<typeof camposB>>;
export interface ItemPlano { id: string; produto: string; campos: Campos }

const camposDoItem = (c: Campos): string[] => [...Object.keys(c).filter((k) => k !== "atributos"), ...Object.keys(c.atributos ?? {}).map((k) => `atributos.${k}`)];

/** Mensagens que o zod daria em inglês. */
const traduzir: z.ZodErrorMap = (i, ctx) => {
  if (i.code === "invalid_type") return { message: i.received === "undefined" ? "não foi informado" : `tipo errado: esperava ${i.expected}, veio ${i.received}` };
  if (i.code === "unrecognized_keys") return { message: `não é aceito aqui: ${i.keys.join(", ")}` };
  if (i.code === "invalid_literal") return { message: `deve ser ${JSON.stringify(i.expected)}` };
  if (i.code === "too_big") return { message: `passa do máximo (${String(i.maximum)})` };
  if (i.code === "too_small") return { message: `abaixo do mínimo (${String(i.minimum)})` };
  return { message: ctx.defaultError };
};

const objeto = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** "Leva A, item 3, produto "Filtro X", campo codigo.para: não foi informado". */
function descrever(bruto: unknown, { path, message }: z.ZodIssue): string {
  const [secao, , indice, ...resto] = path;
  if ((secao === "levaA" || secao === "levaB") && typeof indice === "number") {
    const itens = objeto(objeto(bruto)[secao])["itens"];
    const item = objeto(Array.isArray(itens) ? itens[indice] : undefined);
    const produto = typeof item["produto"] === "string" ? `produto "${item["produto"]}"` : `id ${String(item["id"] ?? "não informado")}`;
    const campo = (resto[0] === "campos" ? resto.slice(1) : resto).join(".");
    return `Leva ${secao.slice(-1)}, item ${indice + 1}, ${produto}${campo ? `, campo ${campo}` : ""}: ${message}`;
  }
  return `${path.join(".") || "plano"}: ${message}`;
}

/** Lê o texto do arquivo; os problemas vêm em português, dizendo o produto e o campo. */
export function lerPlano(texto: string): { plano: Plano; erros: [] } | { plano: null; erros: string[] } {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch (err) {
    return { plano: null, erros: [`O arquivo não é um JSON válido: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const r = planoSchema.safeParse(bruto, { errorMap: traduzir });
  return r.success ? { plano: r.data, erros: [] } : { plano: null, erros: r.error.issues.map((i) => descrever(bruto, i)) };
}
