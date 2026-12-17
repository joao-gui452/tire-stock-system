import type { SugestaoCompra } from "@borracharia/shared";

const SEM_FORNECEDOR = "Sem fornecedor cadastrado";

/** Texto pronto para colar no WhatsApp: itens agrupados por fornecedor, críticos primeiro. */
export function montarListaCompras(itens: readonly SugestaoCompra[]): string {
  const grupos = new Map<string, SugestaoCompra[]>();
  for (const i of itens) {
    if (i.quantidadeSugerida <= 0) continue;
    const chave = i.fornecedorNome ?? SEM_FORNECEDOR;
    grupos.set(chave, [...(grupos.get(chave) ?? []), i]);
  }
  return [...grupos.entries()]
    .map(([fornecedor, linhas]) => `${fornecedor}:\n${linhas.map((l) => `- ${l.quantidadeSugerida}x ${l.nome}`).join("\n")}`)
    .join("\n\n");
}
