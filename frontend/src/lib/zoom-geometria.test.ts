import { describe, expect, it } from "vitest";
import { caixaDe, caixaFinal, transformRecolhido } from "./zoom-geometria";

const vp = { largura: 400, altura: 800 };

describe("caixaFinal", () => {
  it("ocupa a tela menos a margem no celular", () => {
    expect(caixaFinal(vp, 12, 1180, 820)).toEqual({ x: 12, y: 12, w: 376, h: 776 });
  });
  it("limita e centraliza no desktop", () => {
    expect(caixaFinal({ largura: 1600, altura: 1000 }, 12, 1180, 820)).toEqual({ x: 210, y: 90, w: 1180, h: 820 });
  });
  it("nunca devolve tamanho zero", () => {
    expect(caixaFinal({ largura: 10, altura: 10 }, 12, 100, 100).w).toBe(1);
  });
});

describe("caixaDe", () => {
  it("usa o retângulo do elemento", () => {
    expect(caixaDe({ left: 5, top: 6, width: 70, height: 20 }, vp)).toEqual({ x: 5, y: 6, w: 70, h: 20 });
  });
  it("evita largura/altura zero", () => {
    expect(caixaDe({ left: 0, top: 0, width: 0, height: 0 }, vp)).toMatchObject({ w: 1, h: 1 });
  });
  it("sem origem nasce do centro", () => {
    expect(caixaDe(null, vp)).toEqual({ x: 199, y: 399, w: 2, h: 2 });
  });
});

describe("transformRecolhido", () => {
  it("traduz e escala da caixa final para a de origem", () => {
    expect(transformRecolhido({ x: 50, y: 100, w: 100, h: 50 }, { x: 10, y: 20, w: 400, h: 500 }))
      .toBe("translate(40px, 80px) scale(0.25, 0.1)");
  });
});
