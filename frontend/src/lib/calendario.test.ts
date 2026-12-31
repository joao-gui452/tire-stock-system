import { describe, expect, it } from "vitest";
import {
  atalhoAtivo, dataPorExtenso, dentroDosLimites, fimDaSemana, inicioDaSemana, limitar, moverPorTecla, periodoDoAtalho,
  posicionarCalendario, semanasDoMes, somarDias, somarMeses, tituloDoMes,
} from "./calendario";

describe("contas com datas", () => {
  it("vira mês, ano e fevereiro bissexto", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2027-01-01", -1)).toBe("2026-12-31");
    expect(somarDias("2028-02-28", 1)).toBe("2028-02-29");
    expect(somarDias("2026-02-28", 1)).toBe("2026-03-01");
  });
  it("somar meses para no último dia quando o dia não existe", () => {
    expect(somarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(somarMeses("2028-01-31", 1)).toBe("2028-02-29");
    expect(somarMeses("2028-02-29", 12)).toBe("2029-02-28");
    expect(somarMeses("2026-12-15", 1)).toBe("2027-01-15");
    expect(somarMeses("2026-01-15", -1)).toBe("2025-12-15");
  });
  it("não perde dia na virada do horário de verão", () => {
    // 04/11/2018 não teve meia-noite em São Paulo.
    expect(somarDias("2018-11-03", 1)).toBe("2018-11-04");
    expect(somarDias("2018-11-04", 1)).toBe("2018-11-05");
  });
  it("anos de dois dígitos e os extremos não estouram", () => {
    expect(somarDias("0026-01-01", 1)).toBe("0026-01-02");
    expect(somarDias("0001-01-01", -1)).toBe("0001-01-01");
    expect(somarMeses("9999-12-31", 1)).toBe("9999-12-31");
  });
  it("respeita min e max, incluindo as pontas", () => {
    const l = { min: "2026-12-10", max: "2026-12-20" };
    expect([dentroDosLimites("2026-12-09", l), dentroDosLimites("2026-12-10", l), dentroDosLimites("2026-12-20", l), dentroDosLimites("2026-12-21", l)]).toEqual([false, true, true, false]);
    expect(limitar("2026-01-01", l)).toBe("2026-12-10");
    expect(limitar("2027-01-01", l)).toBe("2026-12-20");
    expect(limitar("2027-01-01", {})).toBe("2027-01-01");
  });
});

describe("mês na tela", () => {
  it("tem 6 semanas de domingo a sábado, com os dias vizinhos", () => {
    const s = semanasDoMes("2026-12-30");
    expect(s).toHaveLength(6);
    expect(s.every((x) => x.length === 7)).toBe(true);
    expect(s[0]?.[0]).toBe("2026-11-29");
    expect(s[0]?.[2]).toBe("2026-12-01");
    expect(s[5]?.[6]).toBe("2027-01-09");
  });
  it("mês que começa no domingo começa na primeira casa", () => {
    expect(semanasDoMes("2026-02-10")[0]?.[0]).toBe("2026-02-01");
  });
  it("escreve em português", () => {
    expect(tituloDoMes("2026-03-01")).toBe("março de 2026");
    expect(dataPorExtenso("2026-12-30")).toBe("quarta-feira, 30 de dezembro de 2026");
  });
});

describe("teclado", () => {
  it("setas, semana, mês e ano", () => {
    const d = "2026-12-30";
    expect(moverPorTecla(d, "ArrowRight", false)).toBe("2026-12-31");
    expect(moverPorTecla(d, "ArrowDown", false)).toBe("2027-01-06");
    expect(moverPorTecla(d, "Home", false)).toBe(inicioDaSemana(d));
    expect(moverPorTecla(d, "End", false)).toBe(fimDaSemana(d));
    expect([inicioDaSemana(d), fimDaSemana(d)]).toEqual(["2026-12-27", "2027-01-02"]);
    expect(moverPorTecla(d, "PageUp", false)).toBe("2026-11-30");
    expect(moverPorTecla(d, "PageDown", true)).toBe("2027-12-30");
    expect(moverPorTecla(d, "a", false)).toBeNull();
  });
});

describe("atalhos de período", () => {
  it("calcula cada um, também na virada do ano", () => {
    expect(periodoDoAtalho("hoje", "2027-01-01")).toEqual({ de: "2027-01-01", ate: "2027-01-01" });
    expect(periodoDoAtalho("ontem", "2027-01-01")).toEqual({ de: "2026-12-31", ate: "2026-12-31" });
    expect(periodoDoAtalho("7-dias", "2027-01-03")).toEqual({ de: "2026-12-28", ate: "2027-01-03" });
    expect(periodoDoAtalho("este-mes", "2026-12-30")).toEqual({ de: "2026-12-01", ate: "2026-12-30" });
  });
  it("marca o ativo; período à mão não marca nenhum", () => {
    expect(atalhoAtivo({ de: "2026-12-29", ate: "2026-12-29" }, "2026-12-30", null)).toBe("ontem");
    expect(atalhoAtivo({ de: "2026-12-28", ate: "2026-12-29" }, "2026-12-30", "hoje")).toBeNull();
    expect(atalhoAtivo({ de: "", ate: "2026-12-30" }, "2026-12-30", "hoje")).toBeNull();
  });
  it("quando dois coincidem, vale o tocado", () => {
    const p = { de: "2026-12-01", ate: "2026-12-01" };
    expect(atalhoAtivo(p, "2026-12-01", null)).toBe("hoje");
    expect(atalhoAtivo(p, "2026-12-01", "este-mes")).toBe("este-mes");
  });
});

describe("posição", () => {
  const painel = { largura: 332, altura: 420 };
  const tela = { largura: 1280, altura: 800 };
  const campo = (left: number, top: number) => ({ left, top, right: left + 188, bottom: top + 48 });

  it("abre embaixo, alinhado ao campo", () => {
    expect(posicionarCalendario(campo(280, 120), painel, tela)).toEqual({ left: 280, top: 172 });
  });
  it("na borda direita recua para caber", () => {
    expect(posicionarCalendario(campo(1090, 120), painel, tela)).toEqual({ left: 940, top: 172 });
  });
  it("sem espaço embaixo abre em cima", () => {
    expect(posicionarCalendario(campo(280, 700), painel, tela)).toEqual({ left: 280, top: 276 });
  });
  it("tela baixa: abre ao lado, sem cobrir o campo", () => {
    const baixa = { largura: 900, altura: 460 };
    expect(posicionarCalendario(campo(100, 200), painel, baixa)).toEqual({ left: 292, top: 32 });
    expect(posicionarCalendario(campo(600, 200), painel, baixa)).toEqual({ left: 264, top: 32 });
  });
  it("nunca começa fora da tela, mesmo sem caber", () => {
    expect(posicionarCalendario(campo(50, 100), painel, { largura: 300, altura: 300 })).toEqual({ left: 8, top: 8 });
  });
});
