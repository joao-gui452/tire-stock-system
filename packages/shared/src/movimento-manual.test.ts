import { describe, expect, it } from "vitest";
import { movimentoLoteSchema, movimentoSchema, TIPOS_MOVIMENTO } from "./index.js";

const ID = "00000000-0000-4000-8000-000000000000";
const aceita = (tipo: string, quantidade: number, precoUnitario?: number | null): boolean =>
  movimentoLoteSchema.safeParse({ motivo: "Teste", itens: [{ produtoId: ID, tipo, quantidade, precoUnitario }] }).success;

describe("lançamento manual de estoque", () => {
  it.each([["COMPRA", 2], ["AJUSTE", 1], ["AJUSTE", -1], ["PERDA", -1]])("aceita %s %i", (tipo, quantidade) => {
    expect(aceita(tipo, quantidade)).toBe(true);
    expect(aceita(tipo, quantidade, null)).toBe(true);
  });

  it.each([["VENDA", -1], ["INVENTARIO", 1]])("recusa %s, com e sem preço", (tipo, quantidade) => {
    expect(aceita(tipo, quantidade)).toBe(false);
    expect(aceita(tipo, quantidade, 10)).toBe(false);
  });

  it("custo só na compra", () => {
    expect(aceita("COMPRA", 2, 10)).toBe(true);
    expect(aceita("AJUSTE", -1, 10)).toBe(false);
    expect(aceita("PERDA", -1, 10)).toBe(false);
  });

  it("o histórico continua lendo todos os tipos", () => {
    for (const tipo of TIPOS_MOVIMENTO) {
      const m = { id: "1", produtoId: ID, tipo, quantidade: 1, precoUnitario: 10, motivo: "Teste", usuarioNome: null, origem: "planilha", criadoEm: "2026-01-01T00:00:00.000Z" };
      expect(movimentoSchema.safeParse(m).success, tipo).toBe(true);
    }
  });
});
