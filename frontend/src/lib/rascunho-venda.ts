import { z } from "zod";
import { itemVendaSchema } from "./venda-itens";

/**
 * Venda em andamento guardada na aba do navegador (sessionStorage): sobrevive a recarregar e a trocar de tela.
 * Uma por usuário, e sem custo: só o que a pessoa escolheu.
 */
const PREFIXO = "borracharia:venda:";

const rascunhoSchema = z.object({
  itens: z.array(itemVendaSchema),
  cliente: z.object({ id: z.string().uuid(), nome: z.string() }).nullable(),
  /** O pedido saiu e a resposta não chegou: a venda PODE ter sido gravada. */
  semResposta: z.boolean(),
});
export type RascunhoVenda = { [K in keyof z.infer<typeof rascunhoSchema>]: Readonly<z.infer<typeof rascunhoSchema>[K]> };
export const RASCUNHO_VAZIO: RascunhoVenda = { itens: [], cliente: null, semResposta: false };

type Armazem = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Navegador com armazenamento bloqueado: a venda segue só na memória. */
function tentar<T>(fn: () => T, senao: T): T {
  try { return fn(); } catch { return senao; }
}

export function lerRascunho(armazem: () => Armazem, usuarioId: string): RascunhoVenda {
  return tentar(() => {
    const lido = rascunhoSchema.safeParse(JSON.parse(armazem().getItem(PREFIXO + usuarioId) ?? "null"));
    return lido.success ? lido.data : RASCUNHO_VAZIO;
  }, RASCUNHO_VAZIO);
}

export function guardarRascunho(armazem: () => Armazem, usuarioId: string, { itens, cliente, semResposta }: RascunhoVenda): void {
  tentar(() => {
    if (itens.length === 0 && cliente === null) armazem().removeItem(PREFIXO + usuarioId);
    else armazem().setItem(PREFIXO + usuarioId, JSON.stringify({ itens, cliente, semResposta }));
  }, undefined);
}

export function apagarRascunho(armazem: () => Armazem, usuarioId: string): void {
  tentar(() => armazem().removeItem(PREFIXO + usuarioId), undefined);
}
