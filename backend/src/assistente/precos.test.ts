import { describe, expect, it } from "vitest";
import { custoEstimadoUsd } from "./precos.js";

describe("custoEstimadoUsd", () => {
  it("Haiku 5.5: soma entrada, saída, cache de leitura e de escrita", () => {
    const usd = custoEstimadoUsd("claude-haiku-5-5", { entrada: 1_000_000, saida: 1_000_000, cacheLeitura: 1_000_000, cacheEscrita: 0 });
    // 1M entrada (0,10) + 1M saída (0,50) + 1M cache lido (0,01) — mas o prompt (2M) passa de 100k: faixa cara
    expect(usd).toBeCloseTo(0.5 + 2.5 + 0.05, 6);
  });

  it("Haiku 5.5: prompt pequeno usa a faixa barata", () => {
    const usd = custoEstimadoUsd("claude-haiku-5-5", { entrada: 10_000, saida: 1_000, cacheLeitura: 0, cacheEscrita: 0 });
    expect(usd).toBeCloseTo((10_000 * 0.1 + 1_000 * 0.5) / 1_000_000, 6);
  });

  it("Sonnet 5.5: preço único", () => {
    const usd = custoEstimadoUsd("claude-sonnet-5-5", { entrada: 100_000, saida: 10_000, cacheLeitura: 200_000, cacheEscrita: 50_000 });
    expect(usd).toBeCloseTo((100_000 * 2 + 10_000 * 10 + 200_000 * 0.1 + 50_000 * 2.5) / 1_000_000, 6);
  });

  it("modelo desconhecido usa o preço conservador (nunca subestima)", () => {
    const desconhecido = custoEstimadoUsd("modelo-novo", { entrada: 1000, saida: 1000, cacheLeitura: 0, cacheEscrita: 0 });
    const sonnet = custoEstimadoUsd("claude-sonnet-5-5", { entrada: 1000, saida: 1000, cacheLeitura: 0, cacheEscrita: 0 });
    expect(desconhecido).toBeGreaterThanOrEqual(sonnet);
  });

  it("sem uso, custo zero", () => {
    expect(custoEstimadoUsd("claude-haiku-5-5", { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 })).toBe(0);
  });
});
