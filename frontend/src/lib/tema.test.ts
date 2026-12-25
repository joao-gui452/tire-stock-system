import { describe, expect, it, vi } from "vitest";
import { COR_DA_BARRA } from "./paleta";
import { CHAVE_TEMA, aplicarTema, guardarPreferencia, lerPreferencia, normalizarPreferencia, resolverEscuro, scriptInicialTema } from "./tema";

function armazemFalso(inicial: string | null = null) {
  let valor = inicial;
  return {
    getItem: () => valor,
    setItem: (_: string, v: string) => { valor = v; },
    removeItem: () => { valor = null; },
  };
}
const bloqueado = () => { throw new Error("SecurityError"); };

/** Só o pedaço do Document que o tema usa. */
function documentoFalso() {
  const classes = new Set<string>();
  const metas: Array<{ id: string; atributos: Record<string, string>; setAttribute: (n: string, v: string) => void }> = [];
  const doc = {
    documentElement: { classList: { toggle: (c: string, liga: boolean) => { if (liga) classes.add(c); else classes.delete(c); } } },
    getElementById: (id: string) => metas.find((m) => m.id === id) ?? null,
    createElement: () => {
      const atributos: Record<string, string> = {};
      return { id: "", atributos, setAttribute: (n: string, v: string) => { atributos[n] = v; } };
    },
    head: { prepend: (m: (typeof metas)[number]) => { metas.unshift(m); } },
  };
  // O ambiente de teste é Node, sem DOM: o objeto cobre exatamente os métodos usados por aplicarTema.
  return { doc: doc as unknown as Document, estado: () => ({ escuro: classes.has("escuro"), barra: metas[0]?.atributos.content, metas: metas.length }) };
}

describe("preferência de tema", () => {
  it("valor ausente ou estranho vira automático", () => {
    expect(normalizarPreferencia(null)).toBe("automatico");
    expect(normalizarPreferencia("dark")).toBe("automatico");
    expect(normalizarPreferencia("escuro")).toBe("escuro");
  });

  it("só o automático segue o aparelho", () => {
    expect(resolverEscuro("automatico", true)).toBe(true);
    expect(resolverEscuro("automatico", false)).toBe(false);
    expect(resolverEscuro("claro", true)).toBe(false);
    expect(resolverEscuro("escuro", false)).toBe(true);
  });

  it("guarda, lê e volta ao automático", () => {
    const a = armazemFalso();
    guardarPreferencia(() => a, "escuro");
    expect(lerPreferencia(() => a)).toBe("escuro");
    guardarPreferencia(() => a, "automatico");
    expect(a.getItem()).toBeNull();
  });

  it("tolera localStorage bloqueado", () => {
    expect(lerPreferencia(bloqueado)).toBe("automatico");
    expect(() => guardarPreferencia(bloqueado, "claro")).not.toThrow();
  });
});

describe("aplicarTema", () => {
  it("troca a classe e reaproveita a mesma meta da barra", () => {
    const { doc, estado } = documentoFalso();
    aplicarTema(doc, true);
    expect(estado()).toEqual({ escuro: true, barra: COR_DA_BARRA.escuro, metas: 1 });
    aplicarTema(doc, false);
    expect(estado()).toEqual({ escuro: false, barra: COR_DA_BARRA.claro, metas: 1 });
  });
});

describe("script inicial", () => {
  const rodar = (armazem: () => unknown, sistema: boolean) => {
    const { doc, estado } = documentoFalso();
    const matchMedia = vi.fn(() => ({ matches: sistema }));
    const janela = { get localStorage() { return armazem(); } };
    // `with` reproduz o acesso global: ler localStorage bloqueado precisa lançar erro DENTRO do script.
    new Function("janela", "document", "matchMedia", `with(janela){${scriptInicialTema()}}`)(janela, doc, matchMedia);
    return estado();
  };

  it.each([null, "claro", "escuro", "lixo"])("concorda com o módulo quando está guardado %s", (guardado) => {
    for (const sistema of [true, false]) {
      const a = armazemFalso(guardado);
      const { doc, estado } = documentoFalso();
      aplicarTema(doc, resolverEscuro(lerPreferencia(() => a), sistema));
      expect(rodar(() => a, sistema)).toEqual(estado());
    }
  });

  it("segue o aparelho com localStorage bloqueado", () => {
    expect(rodar(bloqueado, true).escuro).toBe(true);
    expect(rodar(bloqueado, false).escuro).toBe(false);
  });

  it("não fecha a tag <script> por acidente", () => {
    expect(scriptInicialTema()).not.toContain("<");
    expect(scriptInicialTema()).toContain(CHAVE_TEMA);
  });
});
