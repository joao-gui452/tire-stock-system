import { describe, expect, it } from "vitest";
import type { SugestaoCompra } from "@borracharia/shared";
import { montarListaCompras } from "./lista-compras";

const item = (nome: string, quantidadeSugerida: number, fornecedorNome: string | null): SugestaoCompra => ({
  produtoId: "00000000-0000-4000-8000-000000000000", nome, categoria: "Pneu", categoriaId: "p", atributos: {}, atributosNa: [], medida: null, saldo: 0, estoqueMinimo: 0, vendaDia: 1,
  diasEstoque: 0, urgencia: "CRITICO", quantidadeSugerida, fornecedorId: null, fornecedorNome, prazoDias: 7,
  custo: null, precoTabela: null, lucroPotencial: null, motivo: "",
});

describe("montarListaCompras", () => {
  it("agrupa por fornecedor e mantém a ordem de urgência recebida", () => {
    const texto = montarListaCompras([item("Pneu A", 8, "Rápida"), item("Bateria", 2, null), item("Pneu B", 3, "Rápida")]);
    expect(texto).toBe("Rápida:\n- 8x Pneu A\n- 3x Pneu B\n\nSem fornecedor cadastrado:\n- 2x Bateria");
  });
  it("ignora quantidade zero e devolve vazio sem itens", () => {
    expect(montarListaCompras([item("X", 0, null)])).toBe("");
    expect(montarListaCompras([])).toBe("");
  });
});
