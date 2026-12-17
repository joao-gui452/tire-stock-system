import { describe, expect, it } from "vitest";
import { dataLocal, diasAtras, textoDeterministico } from "./resumo-diario.js";

describe("datas locais", () => {
  it("usa o fuso do negócio, não o UTC", () => {
    // 02:00 UTC de 16/12 ainda é 15/12 em São Paulo (UTC-3)
    expect(dataLocal(new Date("2026-12-16T02:00:00Z"), "America/Sao_Paulo")).toBe("2026-12-15");
    expect(dataLocal(new Date("2026-12-16T12:00:00Z"), "America/Sao_Paulo")).toBe("2026-12-16");
  });

  it("diasAtras atravessa mês e ano", () => {
    expect(diasAtras("2026-01-03", 6)).toBe("2025-12-28");
    expect(diasAtras("2026-03-01", 1)).toBe("2026-02-28");
  });
});

describe("textoDeterministico", () => {
  it("sem alertas", () => {
    expect(textoDeterministico("João Silva", [], "Bom dia")).toBe("Bom dia, João! Está tudo em ordem por aqui: nenhum alerta hoje.");
  });

  it("conta alertas e críticos", () => {
    const t = textoDeterministico("Ana", [{ nivel: "CRITICO", texto: "a" }, { nivel: "INFO", texto: "b" }], "Boa tarde");
    expect(t).toBe("Boa tarde, Ana! 2 alerta(s) hoje, 1 crítico(s). Veja abaixo.");
  });
});
