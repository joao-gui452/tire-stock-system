import { describe, expect, it } from "vitest";
import { comPosicao, lerPosicao } from "./historico-telas";

describe("posição no history.state", () => {
  it("vai e volta sem apagar o que o Next guardou", () => {
    const estado = comPosicao({ __NA: true }, 4);
    expect(estado).toMatchObject({ __NA: true });
    expect(lerPosicao(estado)).toBe(4);
  });
  it("aceita estado vazio", () => expect(lerPosicao(comPosicao(null, 0))).toBe(0));
  it("devolve null para entradas sem posição ou com valor estranho", () => {
    for (const estado of [null, undefined, "x", {}, { "borracharia:posicao": "2" }]) expect(lerPosicao(estado)).toBeNull();
  });
});
