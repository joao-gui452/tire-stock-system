import { describe, expect, it } from "vitest";
import { contextoDaMensagem } from "./prompt.js";

describe("contextoDaMensagem", () => {
  it("escreve a data como dd/mm/aaaa no fuso do negócio", () => {
    // 25/12/2026 02:30 UTC ainda é dia 24 em São Paulo.
    const texto = contextoDaMensagem(new Date("2026-12-25T02:30:00Z"), "America/Sao_Paulo", "Ana", "DONO");
    expect(texto).toContain("24/12/2026");
    expect(texto).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
