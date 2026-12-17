import { describe, expect, it } from "vitest";
import { JANELAS_DEMANDA } from "./config.js";
import { calcularDiasEstoque, calcularVendaDiaria } from "./demanda.js";

describe("pesos configurados", () => {
  it("somam 1 e privilegiam janelas recentes", () => {
    expect(JANELAS_DEMANDA.reduce((s, j) => s + j.peso, 0)).toBeCloseTo(1, 10);
    const pesos = JANELAS_DEMANDA.map((j) => j.peso);
    expect([...pesos].sort((a, b) => b - a)).toEqual(pesos);
  });
});

describe("calcularVendaDiaria", () => {
  it("é 0 sem vendas ou sem histórico", () => {
    expect(calcularVendaDiaria({ 30: 0, 60: 0, 90: 0 }, 90)).toBe(0);
    expect(calcularVendaDiaria({ 30: 5, 60: 5, 90: 5 }, 0)).toBe(0);
  });

  it("ritmo constante dá a mesma taxa em qualquer janela", () => {
    // 1 un/dia: 30, 60 e 90 em cada janela
    expect(calcularVendaDiaria({ 30: 30, 60: 60, 90: 90 }, 90)).toBe(1);
  });

  it("pondera mais o ritmo recente", () => {
    const acelerando = calcularVendaDiaria({ 30: 30, 60: 30, 90: 30 }, 90); // tudo no último mês
    const desacelerando = calcularVendaDiaria({ 30: 0, 60: 30, 90: 30 }, 90); // tudo há 1-2 meses
    expect(acelerando).toBeGreaterThan(desacelerando);
    // 0,5×1 + 0,3×0,5 + 0,2×(1/3)
    expect(acelerando).toBeCloseTo(0.5 + 0.15 + 0.0667, 3);
  });

  it("histórico curto não dilui a taxa", () => {
    // 10 dias de sistema, 10 vendas: 1/dia, e não 10/30
    expect(calcularVendaDiaria({ 30: 10, 60: 10, 90: 10 }, 10)).toBe(1);
  });

  it("ignora quantidade negativa", () => {
    expect(calcularVendaDiaria({ 30: -5, 60: -5, 90: -5 }, 90)).toBe(0);
  });
});

describe("calcularDiasEstoque", () => {
  it("divide o saldo pela venda diária", () => {
    expect(calcularDiasEstoque(6, 2)).toBe(3);
    expect(calcularDiasEstoque(1, 0.8)).toBe(1.3);
  });
  it("é null sem vendas e trata saldo negativo como 0", () => {
    expect(calcularDiasEstoque(5, 0)).toBeNull();
    expect(calcularDiasEstoque(-3, 1)).toBe(0);
  });
});
