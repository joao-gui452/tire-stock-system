import { describe, expect, it } from "vitest";
import { calcularGiro } from "./giro.js";
import { agregarMargem, calcularMargem } from "./margem.js";
import { dataNoFuso, diasNoPeriodo, resolverPeriodo, somarDias } from "./periodo.js";

describe("margem", () => {
  it("margem = lucro ÷ receita; null sem receita", () => {
    expect(calcularMargem(400, 100)).toBe(0.25);
    expect(calcularMargem(0, 0)).toBeNull();
  });

  it("agrega e não deixa item sem custo inflar a margem", () => {
    const r = agregarMargem([
      { quantidade: 2, precoCobrado: 100, custo: 60 }, // receita 200, lucro 80
      { quantidade: 1, precoCobrado: 50, custo: null }, // receita 50 sem custo
      { quantidade: 3, precoCobrado: null, custo: 10 }, // histórico sem preço: só unidades
    ]);
    expect(r).toEqual({ unidades: 6, receita: 250, lucro: 80, margem: 0.4, receitaSemCusto: 50 });
  });

  it("margem null quando nenhuma venda tem custo", () => {
    expect(agregarMargem([{ quantidade: 1, precoCobrado: 50, custo: null }]).margem).toBeNull();
  });

  it("lucro negativo (venda abaixo do custo) gera margem negativa", () => {
    expect(agregarMargem([{ quantidade: 1, precoCobrado: 80, custo: 100 }]).margem).toBe(-0.25);
  });
});

describe("giro", () => {
  it("calcula giro e cobertura", () => {
    expect(calcularGiro({ unidadesVendidas: 10, saldo: 5, diasPeriodo: 30, custo: 100 })).toEqual({
      giro: 2, diasCobertura: 15, parado: false, capitalParado: null,
    });
  });
  it("parado: tem saldo e não vendeu; capital = saldo × custo", () => {
    expect(calcularGiro({ unidadesVendidas: 0, saldo: 4, diasPeriodo: 30, custo: 250 })).toEqual({
      giro: 0, diasCobertura: null, parado: true, capitalParado: 1000,
    });
  });
  it("parado sem custo não inventa capital; sem saldo não tem giro", () => {
    expect(calcularGiro({ unidadesVendidas: 0, saldo: 4, diasPeriodo: 30, custo: null }).capitalParado).toBeNull();
    expect(calcularGiro({ unidadesVendidas: 3, saldo: 0, diasPeriodo: 30, custo: 10 }).giro).toBeNull();
  });
});

describe("periodo", () => {
  it("somarDias e diasNoPeriodo contam as duas pontas", () => {
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(diasNoPeriodo({ de: "2026-12-01", ate: "2026-12-30" })).toBe(30);
  });
  it("padrão = últimos 30 dias terminando hoje", () => {
    expect(resolverPeriodo({}, "2026-12-30")).toEqual({ de: "2026-12-01", ate: "2026-12-30" });
  });
  it("respeita datas informadas e recusa intervalo invertido", () => {
    expect(resolverPeriodo({ de: "2026-01-01", ate: "2026-01-10" }, "2026-12-30")).toEqual({ de: "2026-01-01", ate: "2026-01-10" });
    expect(() => resolverPeriodo({ de: "2026-02-01", ate: "2026-01-01" }, "2026-12-30")).toThrow();
  });
  it("data no fuso do negócio (00:30 UTC ainda é ontem em São Paulo)", () => {
    expect(dataNoFuso(new Date("2026-12-16T00:30:00Z"), "America/Sao_Paulo")).toBe("2026-12-15");
  });
});
