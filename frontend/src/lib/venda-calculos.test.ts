import { createFormControl } from "react-hook-form";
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
      { quantidade: 2, precoUnitario: 400, custo: 250 },
      { quantidade: 1, precoUnitario: 100, custo: null },
    ]);
    expect(r).toEqual({ total: 900, lucro: 300, itensSemCusto: 1 });
  });
  it("preço ou quantidade em branco (NaN) conta como zero", () => {
    expect(resumirCarrinho([{ quantidade: 1, precoUnitario: NaN, custo: null }, { quantidade: NaN, precoUnitario: 50, custo: 20 }]))
      .toEqual({ total: 0, lucro: 0, itensSemCusto: 1 });
  });
  it("item à espera do preço não aparece como prejuízo", () => {
    expect(resumirCarrinho([{ quantidade: 1, precoUnitario: NaN, custo: 200 }, { quantidade: 1, precoUnitario: 50, custo: 20 }]))
      .toEqual({ total: 50, lucro: 30, itensSemCusto: 0 });
  });
  it("acompanha o formulário mesmo quando a lista mantém a mesma referência", () => {
    const { watch, setValue, reset } = createFormControl({ defaultValues: { itens: [{ quantidade: 1, precoUnitario: 320, custo: 200 }] } });
    reset(); // sem a tela montada, `watch` só devolve os valores iniciais até o primeiro reset
    const antes = watch("itens");
    expect(resumirCarrinho(antes)).toMatchObject({ total: 320, lucro: 120 });
    setValue("itens.0.precoUnitario", 300);
    const depois = watch("itens");
    expect(depois).toBe(antes); // por isso o total não pode ser memorizado por `itens`
    expect(resumirCarrinho(depois)).toMatchObject({ total: 300, lucro: 100 });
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
