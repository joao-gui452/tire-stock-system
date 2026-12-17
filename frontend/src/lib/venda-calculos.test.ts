import { describe, expect, it } from "vitest";
import { dataLocalISO, precoDifereDaTabela, resumirCarrinho, rotuloVariacao, variacaoPreco } from "./venda-calculos";

describe("variacaoPreco", () => {
  it("desconto é negativo e acréscimo positivo", () => {
    expect(variacaoPreco(400, 360)).toBeCloseTo(-0.1);
    expect(variacaoPreco(400, 440)).toBeCloseTo(0.1);
  });
  it("sem tabela não há variação", () => {
    expect(variacaoPreco(null, 100)).toBeNull();
    expect(variacaoPreco(0, 100)).toBeNull();
  });
});

describe("precoDifereDaTabela", () => {
  it("igual não exige motivo; diferente exige", () => {
    expect(precoDifereDaTabela(385, 385)).toBe(false);
    expect(precoDifereDaTabela(385, 380)).toBe(true);
  });
  it("sem preço de tabela exige motivo", () => expect(precoDifereDaTabela(null, 50)).toBe(true));
  it("não erra por ponto flutuante", () => expect(precoDifereDaTabela(0.1 + 0.2, 0.3)).toBe(false));
});

describe("resumirCarrinho", () => {
  it("soma total e lucro e conta itens sem custo", () => {
    const r = resumirCarrinho([
      { quantidade: 2, precoCobrado: 400, precoTabela: 400, custo: 250 },
      { quantidade: 1, precoCobrado: 100, precoTabela: 120, custo: null },
    ]);
    expect(r).toEqual({ total: 900, lucro: 300, itensSemCusto: 1 });
  });
});

describe("rotuloVariacao", () => {
  it("formata em português", () => {
    expect(rotuloVariacao(-0.125)).toBe("12,5% de desconto");
    expect(rotuloVariacao(0.05)).toBe("5,0% acima da tabela");
  });
});

describe("dataLocalISO", () => {
  it("usa o dia local", () => expect(dataLocalISO(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05"));
});
