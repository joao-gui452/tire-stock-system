import { describe, expect, it } from "vitest";
import { escolherModelo } from "./modelo.js";

const modelos = { rapido: "rapido-x", analise: "analise-y" };

describe("escolherModelo", () => {
  it("pergunta de rotina usa o modelo rápido com esforço baixo", () => {
    const e = escolherModelo("quanto tem de pneu 175/70 r13?", false, modelos);
    expect(e).toEqual({ modelo: "rapido-x", esforco: "low", motivo: "rotina" });
  });

  it.each(["qual a margem de lucro dessa semana?", "compare as vendas de março e abril", "por que as vendas caíram?", "faça uma análise do giro"])(
    "pergunta analítica '%s' usa o modelo de análise",
    (texto) => {
      expect(escolherModelo(texto, false, modelos)).toMatchObject({ modelo: "analise-y", esforco: "medium", motivo: "analitica" });
    },
  );

  it("foto sempre usa o modelo de análise", () => {
    expect(escolherModelo("lança essa nota", true, modelos)).toMatchObject({ modelo: "analise-y", motivo: "imagem" });
  });
});
