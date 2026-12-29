import { z } from "zod";
import { MOTIVO_MAX_CHARS, motivoSchema, vendaItemInputSchema, type Produto, type VendaInput } from "@borracharia/shared";
import { lerNumero, textoDinheiro } from "./edicao-produtos";
import { precoDifereDaTabela, type ItemCalculo } from "./venda-calculos";

/**
 * Regras puras dos itens da venda. O item guarda só o que a pessoa decidiu; estoque, preço de tabela e custo vêm
 * sempre do catálogo atual, então uma venda retomada (ou um estoque que mudou) é conferida sozinha.
 */
export const itemVendaSchema = z.object({
  produtoId: z.string().uuid(),
  nome: z.string(),
  /** null = campo em branco. */
  quantidade: z.number().int().min(0).nullable(),
  /** Texto digitado no campo de preço; null = segue o preço de tabela. */
  preco: z.string().max(20).nullable(),
  motivo: z.string().max(MOTIVO_MAX_CHARS),
  /** Preço de tabela que a pessoa viu ao pôr o item na venda. */
  tabelaVista: z.number().nullable(),
});
export type ItemVenda = z.infer<typeof itemVendaSchema>;
export type ProdutoDaVenda = Pick<Produto, "id" | "nome" | "saldo" | "precoTabela" | "custo">;

// ─── Quantidade ────────────────────────────────────────────────────────

export const quantidadeNaVenda = (itens: readonly ItemVenda[], id: string): number => itens.find((i) => i.produtoId === id)?.quantidade ?? 0;

/** Põe mais uma unidade. Devolve a MESMA lista quando não há estoque para isso. */
export function somarUm(itens: readonly ItemVenda[], p: ProdutoDaVenda): readonly ItemVenda[] {
  const atual = itens.find((i) => i.produtoId === p.id);
  const nova = (atual?.quantidade ?? 0) + 1;
  if (nova > p.saldo) return itens;
  if (atual) return itens.map((i) => (i === atual ? { ...i, quantidade: nova } : i));
  return [...itens, { produtoId: p.id, nome: p.nome, quantidade: nova, preco: null, motivo: "", tabelaVista: p.precoTabela }];
}

/** Tira uma unidade; a última tira o item da venda. */
export function tirarUm(itens: readonly ItemVenda[], id: string): readonly ItemVenda[] {
  return itens.flatMap((i) => {
    if (i.produtoId !== id) return [i];
    const nova = (i.quantidade ?? 0) - 1;
    return nova > 0 ? [{ ...i, quantidade: nova }] : [];
  });
}

// ─── Conferência com o catálogo ────────────────────────────────────────

export interface LinhaVenda extends ItemCalculo {
  item: ItemVenda;
  saldo: number;
  precoTabela: number | null;
  /** Texto do campo de preço. */
  textoPreco: string;
  /** Preço diferente da tabela (ou sem tabela): pede motivo. */
  difere: boolean;
  /** Preço de tabela de quando o item entrou, se mudou desde então e a venda segue a tabela. */
  tabelaAntes: { valor: number | null } | null;
  /** Problemas que a pessoa não causou agora (estoque mudou, produto saiu): aparecem na hora. */
  impedimento: string | null;
  /** O que falta preencher. */
  erros: { quantidade?: string; preco?: string; motivo?: string };
}

const { precoUnitario: precoSchema } = vendaItemInputSchema.shape;

function erroDoPreco(texto: string, valor: number | null | undefined): string | undefined {
  if (texto.trim() === "") return "Informe o preço";
  if (valor === undefined || !precoSchema.safeParse(valor).success) return "Digite um valor, como 1.234,56";
  return undefined;
}

/** Junta cada item ao produto atual e aponta o que impede a venda. Catálogo nulo = ainda carregando: nada a conferir. */
export function conferirItens(itens: readonly ItemVenda[], catalogo: ReadonlyMap<string, ProdutoDaVenda> | null): LinhaVenda[] {
  return itens.map((item) => {
    const p = catalogo ? catalogo.get(item.produtoId) : { saldo: Infinity, precoTabela: item.tabelaVista, custo: null };
    const precoTabela = p ? p.precoTabela : item.tabelaVista;
    const textoPreco = item.preco ?? (precoTabela === null ? "" : textoDinheiro(precoTabela));
    const lido = lerNumero(textoPreco);
    const erroPreco = erroDoPreco(textoPreco, lido);
    const precoUnitario = erroPreco || typeof lido !== "number" ? NaN : lido;
    const difere = precoTabela === null || (Number.isFinite(precoUnitario) && precoDifereDaTabela(precoTabela, precoUnitario));
    const motivo = difere ? motivoSchema.safeParse(item.motivo) : null;
    const saldo = p?.saldo ?? 0;
    const quantidade = item.quantidade ?? NaN;
    return {
      item, saldo, precoTabela, textoPreco, precoUnitario, quantidade, difere,
      custo: p?.custo ?? null,
      tabelaAntes: p && item.preco === null && item.tabelaVista !== p.precoTabela ? { valor: item.tabelaVista } : null,
      impedimento: !p ? "Este produto não está mais à venda. Tire-o para continuar."
        : saldo <= 0 ? "Acabou o estoque. Tire o item para continuar."
        : quantidade > saldo ? `Só há ${saldo} em estoque`
        : null,
      erros: {
        ...(quantidade >= 1 ? {} : { quantidade: "Informe a quantidade" }),
        ...(erroPreco ? { preco: erroPreco } : {}),
        ...(motivo && !motivo.success ? { motivo: item.motivo.trim() === "" ? "Informe o motivo do preço" : motivo.error.issues[0]?.message ?? "Motivo inválido" } : {}),
      },
    };
  });
}

export const temProblema = (l: LinhaVenda): boolean => l.impedimento !== null || Object.keys(l.erros).length > 0;

/** Pedido da API. Só chamar sem problemas (`temProblema`). */
export function montarVenda(linhas: readonly LinhaVenda[], clienteId: string | null): VendaInput {
  return {
    clienteId,
    clienteNome: null,
    itens: linhas.map((l) => ({
      produtoId: l.item.produtoId, quantidade: l.quantidade, precoUnitario: l.precoUnitario,
      motivoPreco: l.difere ? l.item.motivo.trim() : null,
    })),
  };
}
