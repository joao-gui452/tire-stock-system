import { describe, expect, it } from "vitest";
import { calcularTotais, exigeMotivoPreco } from "./vendas.calculo.js";

describe("exigeMotivoPreco", () => {
  it("não exige quando o preço cobrado é o da tabela", () => {
    expect(exigeMotivoPreco(385, 385)).toBe(false);
  });
  it("exige em desconto e em acréscimo", () => {
    expect(exigeMotivoPreco(385, 350)).toBe(true);
    expect(exigeMotivoPreco(385, 400)).toBe(true);
  });
  it("exige quando o produto não tem preço de tabela", () => {
    expect(exigeMotivoPreco(null, 100)).toBe(true);
  });
  it("ignora ruído de ponto flutuante", () => {
    expect(exigeMotivoPreco(0.3, 0.1 + 0.2)).toBe(false);
  });
});

describe("calcularTotais", () => {
  it("soma total e lucro", () => {
    const t = calcularTotais([
      { quantidade: 2, precoCobrado: 385, custo: 250 },
      { quantidade: 1, precoCobrado: 280, custo: 219.61 },
    ]);
    expect(t).toEqual({ total: 1050, lucro: 330.39, itensSemCusto: 0 });
  });
  it("ignora itens sem custo no lucro e os conta", () => {
    const t = calcularTotais([
      { quantidade: 1, precoCobrado: 100, custo: null },
      { quantidade: 3, precoCobrado: 50, custo: 30 },
    ]);
    expect(t).toEqual({ total: 250, lucro: 60, itensSemCusto: 1 });
  });
  it("lucro pode ser negativo quando há desconto abaixo do custo", () => {
    expect(calcularTotais([{ quantidade: 1, precoCobrado: 200, custo: 250 }]).lucro).toBe(-50);
  });
});
