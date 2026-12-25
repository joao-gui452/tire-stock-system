import { describe, expect, it } from "vitest";
import { lerGrupos, salvarGrupo } from "./menu-grupos";

function memoria(inicial: string | null = null) {
  let valor = inicial;
  return { getItem: () => valor, setItem: (_: string, v: string) => { valor = v; } };
}

describe("grupos do menu", () => {
  it("lembra cada grupo sem apagar os outros", () => {
    const m = memoria();
    salvarGrupo("vendas", true, m);
    salvarGrupo("estoque", false, m);
    expect(lerGrupos(m)).toEqual({ vendas: true, estoque: false });
  });
  it("ignora conteúdo inválido", () => {
    for (const lixo of ["{", "null", "[]", "3"]) expect(lerGrupos(memoria(lixo)), lixo).toEqual({});
    expect(lerGrupos(memoria('{"vendas":true,"estoque":"sim"}'))).toEqual({ vendas: true });
  });
  it("não quebra sem armazenamento ou com ele bloqueado", () => {
    const bloqueado = {
      getItem: () => { throw new Error("bloqueado"); },
      setItem: () => { throw new Error("cheio"); },
    };
    expect(lerGrupos(null)).toEqual({});
    expect(lerGrupos(bloqueado)).toEqual({});
    expect(() => salvarGrupo("vendas", true, null)).not.toThrow();
    expect(() => salvarGrupo("vendas", true, bloqueado)).not.toThrow();
  });
});
