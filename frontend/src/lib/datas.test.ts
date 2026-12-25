import { describe, expect, it } from "vitest";
import { aplicarMascaraData, brParaIso, dataExiste, formatarDataHoraIso, formatarDataIso, isoParaBr, normalizarEntradaData, reconciliarCampoData, validarDataBr } from "./datas";

describe("dataExiste", () => {
  it("trata anos bissextos", () => {
    expect(dataExiste(2024, 2, 29)).toBe(true);
    expect(dataExiste(2026, 2, 29)).toBe(false);
    expect(dataExiste(1900, 2, 29)).toBe(false);
    expect(dataExiste(2000, 2, 29)).toBe(true);
  });
  it("rejeita limites inválidos", () => {
    expect(dataExiste(2026, 4, 31)).toBe(false);
    expect(dataExiste(2026, 13, 1)).toBe(false);
    expect(dataExiste(2026, 0, 1)).toBe(false);
    expect(dataExiste(0, 1, 1)).toBe(false);
    expect(dataExiste(2026, 1, 0)).toBe(false);
  });
});

describe("conversão ISO <-> BR", () => {
  it("converte nos dois sentidos", () => {
    expect(isoParaBr("2026-12-25")).toBe("25/12/2026");
    expect(brParaIso("25/12/2026")).toBe("2026-12-25");
    expect(brParaIso("29/02/2024")).toBe("2024-02-29");
  });
  it("devolve vazio para entradas inválidas", () => {
    expect(brParaIso("31/02/2026")).toBe("");
    expect(brParaIso("00/00/0000")).toBe("");
    expect(brParaIso("25/12/26")).toBe("");
    expect(brParaIso("")).toBe("");
    expect(isoParaBr("2026-02-30")).toBe("");
    expect(isoParaBr("lixo")).toBe("");
  });
});

describe("máscara", () => {
  it("insere barras ao digitar", () => {
    expect(aplicarMascaraData("2")).toBe("2");
    expect(aplicarMascaraData("25")).toBe("25");
    expect(aplicarMascaraData("251")).toBe("25/1");
    expect(aplicarMascaraData("2512")).toBe("25/12");
    expect(aplicarMascaraData("25122026")).toBe("25/12/2026");
  });
  it("ignora não dígitos e excesso", () => {
    expect(aplicarMascaraData("25/12/2026999")).toBe("25/12/2026");
    expect(aplicarMascaraData("ab25-12.2026")).toBe("25/12/2026");
    expect(aplicarMascaraData("")).toBe("");
  });
  it("apagar com backspace volta sem barra sobrando", () => {
    expect(aplicarMascaraData("25/")).toBe("25");
  });
  it("colar ISO converte para dd/mm/aaaa", () => {
    expect(normalizarEntradaData("2026-12-25")).toBe("25/12/2026");
    expect(normalizarEntradaData(" 25122026 ")).toBe("25/12/2026");
  });
});

describe("validarDataBr", () => {
  it("vazio não é erro", () => {
    expect(validarDataBr("")).toEqual({ iso: "", erro: null });
  });
  it("parcial pede data completa", () => {
    expect(validarDataBr("25/12").erro).toMatch(/dd\/mm\/aaaa/);
  });
  it("data inexistente", () => {
    expect(validarDataBr("31/02/2026").erro).toBe("Essa data não existe.");
    expect(validarDataBr("00/00/0000").erro).toBe("Essa data não existe.");
  });
  it("válida devolve ISO", () => {
    expect(validarDataBr("29/02/2024")).toEqual({ iso: "2024-02-29", erro: null });
  });
  it("respeita min e max", () => {
    expect(validarDataBr("01/01/2026", { min: "2026-02-01" }).erro).toContain("01/02/2026");
    expect(validarDataBr("01/03/2026", { max: "2026-02-01" }).erro).toContain("01/02/2026");
    expect(validarDataBr("01/02/2026", { min: "2026-02-01", max: "2026-02-01" }).iso).toBe("2026-02-01");
  });
});

describe("reconciliarCampoData", () => {
  const recusada = { texto: "20/12/2026", valor: "", informado: "" };

  it("data recusada passa a valer quando o limite muda e a aceita", () => {
    expect(reconciliarCampoData({ ...recusada, min: "2026-12-25" }).informar).toBeNull();
    expect(reconciliarCampoData({ ...recusada, min: "2026-12-10" }).informar).toBe("2026-12-20");
    expect(reconciliarCampoData({ ...recusada, max: "2026-12-30" }).informar).toBe("2026-12-20");
  });
  it("continua vazia se o novo limite ainda a recusa, e o texto fica na tela", () => {
    expect(reconciliarCampoData({ ...recusada, min: "2026-12-22" })).toEqual({ texto: "20/12/2026", informar: null });
  });
  it("a recusa não apaga o texto (o valor vazio veio do próprio campo)", () => {
    expect(reconciliarCampoData({ ...recusada, min: "2026-12-25" }).texto).toBe("20/12/2026");
  });
  it("texto incompleto ou inexistente nunca é informado", () => {
    expect(reconciliarCampoData({ ...recusada, texto: "20/12" }).informar).toBeNull();
    expect(reconciliarCampoData({ ...recusada, texto: "31/02/2026" }).informar).toBeNull();
  });
  it("valor trocado pelo formulário vence o texto recusado", () => {
    expect(reconciliarCampoData({ ...recusada, valor: "2026-12-01" })).toEqual({ texto: "01/12/2026", informar: null });
    expect(reconciliarCampoData({ texto: "20/12/2026", valor: "", informado: "2026-12-20" })).toEqual({ texto: "", informar: null });
  });
  it("De e Até que se contradizem não entram em laço", () => {
    let de = "", ate = "", avisos = 0;
    for (let volta = 0; volta < 10; volta++) {
      const a = reconciliarCampoData({ texto: "28/12/2026", valor: de, informado: de, max: ate || undefined }).informar;
      const b = reconciliarCampoData({ texto: "20/12/2026", valor: ate, informado: ate, min: de || undefined }).informar;
      if (a !== null) { de = a; avisos++; }
      if (b !== null) { ate = b; avisos++; }
    }
    expect(avisos).toBeLessThanOrEqual(2);
  });
});

describe("formatação de exibição", () => {
  it("data pura não sofre fuso", () => {
    expect(formatarDataIso("2026-12-25", "Pacific/Auckland")).toBe("25/12/2026");
  });
  it("instante respeita o fuso do negócio", () => {
    expect(formatarDataHoraIso("2026-12-25T02:30:00Z", "America/Sao_Paulo")).toBe("24/12/2026 23:30");
    expect(formatarDataIso("2026-12-25T02:30:00Z", "America/Sao_Paulo")).toBe("24/12/2026");
  });
  it("meia-noite usa 00 e não 24", () => {
    expect(formatarDataHoraIso("2026-12-25T03:00:00Z", "America/Sao_Paulo")).toBe("25/12/2026 00:00");
  });
  it("valor inválido vira traço", () => {
    expect(formatarDataHoraIso("x")).toBe("—");
    expect(formatarDataIso("x")).toBe("—");
  });
});
