import { z } from "zod";

/**
 * Lista com o tamanho conferido ANTES dos itens. No zod 3, `z.array(item).max(100)` valida todos os itens mesmo
 * depois de passar do máximo: um pedido de 1 MB com meio milhão de itens errados virava meio milhão de erros na
 * memória e derrubava a API. Use sempre esta função em lista que chega de fora; o teste em limites.test.ts cobra.
 */
export function listaLimitada<T extends z.ZodTypeAny>(item: T, { min = 0, max, mensagemMin }: { min?: number; max: number; mensagemMin?: string }) {
  return z
    .custom<z.input<T>[]>((v) => !Array.isArray(v) || v.length <= max, `No máximo ${max} itens`)
    .pipe(z.array(item).min(min, mensagemMin));
}

/** O mesmo para objeto de chaves livres (atributos do produto). */
export function registroLimitado<T extends z.ZodTypeAny>(valor: T, { max, chaveMax }: { max: number; chaveMax: number }) {
  return z
    .custom<Record<string, z.input<T>>>((v) => {
      if (typeof v !== "object" || v === null) return true; // o tipo errado é recusado logo abaixo
      const chaves = Object.keys(v);
      return chaves.length <= max && chaves.every((c) => c.length <= chaveMax);
    }, `No máximo ${max} campos`)
    .pipe(z.record(z.string(), valor));
}
