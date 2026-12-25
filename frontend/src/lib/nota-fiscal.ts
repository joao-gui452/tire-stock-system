import type { ItemNota, Nota, StatusNota } from "@borracharia/shared";

/** Regras puras das telas de nota fiscal. */

export type SituacaoItem = "SEM_PRODUTO" | "CONFERIR" | "NOVO" | "CASADO" | "IGNORADO";

export const ROTULO_SITUACAO: Record<SituacaoItem, string> = {
  SEM_PRODUTO: "Sem produto", CONFERIR: "Conferir", NOVO: "Produto novo", CASADO: "Casado", IGNORADO: "Ignorado",
};
export const ROTULO_STATUS_NOTA: Record<StatusNota, string> = { PENDENTE: "Em revisão", CONFIRMADA: "Lançada", DESCARTADA: "Descartada" };

export const ROTULO_METODO = { APELIDO: "pelo código do fornecedor", EAN: "pelo código de barras", CODIGO: "pelo código do produto", MANUAL: "escolhido na revisão" } as const;

export function situacaoItem(i: Pick<ItemNota, "destino" | "pendencias">): SituacaoItem {
  if (i.destino === "IGNORADO") return "IGNORADO";
  if (i.destino === "PENDENTE") return "SEM_PRODUTO";
  if (i.pendencias.length > 0) return "CONFERIR";
  return i.destino === "NOVO" ? "NOVO" : "CASADO";
}

/** O que impede de confirmar, em frases curtas. Vazio = pode confirmar. */
export function oQueFalta(nota: Pick<Nota, "pendencias" | "itens">, motivo: string, motivoMinimo: number): string[] {
  const contar = (s: SituacaoItem): number => nota.itens.filter((i) => situacaoItem(i) === s).length;
  const frase = (n: number, um: string, varios: string): string[] => (n === 0 ? [] : [n === 1 ? `1 ${um}` : `${n} ${varios}`]);
  return [
    ...nota.pendencias,
    ...frase(contar("SEM_PRODUTO"), "item sem produto", "itens sem produto"),
    ...frase(contar("CONFERIR"), "item para conferir", "itens para conferir"),
    ...(motivo.trim().length < motivoMinimo ? ["Escreva o motivo"] : []),
  ];
}

export interface ResumoNota {
  itens: number;
  unidades: number;
  custoTotal: number;
  novos: ItemNota[];
  /** Um por produto, mesmo que ele apareça em mais de uma linha. */
  custosAlterados: ItemNota[];
  ignorados: ItemNota[];
}

export function resumirNota(itens: readonly ItemNota[]): ResumoNota {
  const entram = itens.filter((i) => i.destino === "PRODUTO" || i.destino === "NOVO");
  const vistos = new Set<string>();
  return {
    itens: entram.length,
    unidades: entram.reduce((s, i) => s + (i.quantidadeEstoque ?? 0), 0),
    // Em centavos: somar reais em ponto flutuante erra o último dígito.
    custoTotal: entram.reduce((s, i) => s + Math.round(i.custoTotal * 100), 0) / 100,
    novos: entram.filter((i) => i.destino === "NOVO"),
    custosAlterados: entram.filter((i) => {
      if (!i.produto || i.destino !== "PRODUTO" || i.custoNovo === null || i.custoNovo === i.produto.custo || vistos.has(i.produto.id)) return false;
      vistos.add(i.produto.id);
      return true;
    }),
    ignorados: itens.filter((i) => i.destino === "IGNORADO"),
  };
}

/** Bytes do arquivo em texto. O padrão é UTF-8, mas há emissor que grava em Windows-1252/ISO-8859-1. */
export function decodificarXml(bytes: ArrayBuffer): string {
  const inicio = new TextDecoder("windows-1252").decode(bytes.slice(0, 200));
  const declarado = /encoding\s*=\s*["']([\w-]+)["']/i.exec(inicio)?.[1]?.toLowerCase();
  if (declarado === "iso-8859-1" || declarado === "windows-1252") return new TextDecoder("windows-1252").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** "35261299…" em blocos de 4, como no DANFE. */
export const formatarChave = (chave: string): string => chave.replace(/(.{4})(?=.)/g, "$1 ");

/** Número digitado com vírgula ou ponto; null se não for um número positivo. */
export function lerFator(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  const n = /^\d+(\.\d{1,4})?$/.test(t) ? Number(t) : 0;
  return n > 0 ? n : null;
}
