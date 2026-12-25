import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PALETA, canais, cor, escala, variaveisDoTema, type Cor, type NomeCor } from "./paleta";

function luminancia(hex: string): number {
  const [r = 0, g = 0, b = 0] = canais(hex).split(" ").map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const TEXTO = 4.5;
const ELEMENTO = 3; // texto grande, ícones e contornos

/** [frente, fundos em que ela aparece de verdade nas telas, mínimo WCAG AA] */
const PARES: Array<[NomeCor, NomeCor[], number]> = [
  ["neutral-900", ["fundo", "superficie", "neutral-50", "neutral-100", "neutral-200", "fundo-neutral-300", "amber-50", "red-50", "emerald-50"], TEXTO],
  ["neutral-800", ["superficie", "neutral-100"], TEXTO],
  ["neutral-700", ["fundo", "superficie", "neutral-50", "neutral-100", "neutral-200", "amber-100", "emerald-100", "amber-50"], TEXTO],
  ["neutral-600", ["fundo", "superficie", "neutral-50", "neutral-100", "neutral-200"], TEXTO],
  ["neutral-500", ["fundo", "superficie", "neutral-50", "neutral-100", "amber-50", "red-50"], TEXTO],
  ["marca-escuro", ["superficie", "neutral-50", "marca-claro", "emerald-50"], TEXTO],
  ["red-600", ["fundo", "superficie", "red-50"], TEXTO],
  ["red-700", ["fundo", "superficie", "neutral-50", "neutral-200", "red-50", "red-100", "emerald-50"], TEXTO],
  ["red-800", ["red-50"], TEXTO],
  ["amber-700", ["fundo", "superficie", "neutral-50", "emerald-50"], TEXTO],
  ["amber-800", ["superficie", "neutral-50", "amber-50", "amber-100"], TEXTO],
  ["amber-900", ["amber-50"], TEXTO],
  ["emerald-700", ["fundo", "superficie", "neutral-50", "emerald-50", "emerald-100"], TEXTO],
  ["emerald-800", ["superficie", "emerald-50", "emerald-100"], TEXTO],
  ["amber-600", ["superficie", "amber-50"], ELEMENTO],
  ["emerald-600", ["superficie"], ELEMENTO],
  ["marca", ["fundo", "superficie"], ELEMENTO],
];

const temas: Array<keyof Cor> = ["claro", "escuro"];

describe.each(temas)("contraste WCAG AA no tema %s", (tema) => {
  it.each(PARES)("%s", (frente, fundos, minimo) => {
    for (const fundo of fundos) {
      expect(contraste(PALETA[frente][tema], PALETA[fundo][tema]), `${frente} sobre ${fundo}`).toBeGreaterThanOrEqual(minimo);
    }
  });

  it("botão de perigo com texto branco", () => {
    for (const fundo of ["fundo-red-600", "fundo-red-700", "fundo-marca-escuro"] as const) {
      expect(contraste("#ffffff", PALETA[fundo][tema]), fundo).toBeGreaterThanOrEqual(TEXTO);
    }
  });
});

describe("laranja da marca e contornos", () => {
  it("no escuro passam em AA cheio", () => {
    const e = (n: NomeCor) => PALETA[n].escuro;
    expect(contraste("#ffffff", e("fundo-marca"))).toBeGreaterThanOrEqual(TEXTO);
    for (const f of ["fundo", "superficie", "neutral-50"] as const) expect(contraste(e("marca"), e(f)), f).toBeGreaterThanOrEqual(TEXTO);
    expect(contraste(e("neutral-300"), e("superficie"))).toBeGreaterThanOrEqual(ELEMENTO); // borda dos campos
    expect(contraste(e("fundo-marca"), e("superficie"))).toBeGreaterThanOrEqual(ELEMENTO);
    expect(contraste(e("emerald-500"), e("neutral-100"))).toBeGreaterThanOrEqual(ELEMENTO); // barras das análises
  });

  // Pendência conhecida: a cor da marca no claro (#e8590c) dá 3,6:1 com branco. Passa para texto grande
  // e ícones, não para texto comum. Mudar a identidade é decisão do dono, então o tema claro a mantém.
  it("no claro a marca só atinge o mínimo de texto grande", () => {
    expect(contraste("#ffffff", PALETA["fundo-marca"].claro)).toBeGreaterThanOrEqual(ELEMENTO);
  });
});

describe("ligação com o Tailwind", () => {
  it("converte hex em canais e aponta para a variável", () => {
    expect(canais("#ff8000")).toBe("255 128 0");
    expect(cor("fundo")).toBe("rgb(var(--cor-fundo) / <alpha-value>)");
  });

  it("define as mesmas variáveis nos dois temas", () => {
    expect(Object.keys(variaveisDoTema("escuro"))).toEqual(Object.keys(variaveisDoTema("claro")));
  });

  it("a escala só traz os tons da própria família", () => {
    expect(Object.keys(escala("neutral"))).toEqual(["50", "100", "200", "300", "400", "500", "600", "700", "800", "900"]);
    expect(Object.keys(escala("red"))).toEqual(["50", "100", "300", "600", "700", "800"]);
  });
});

describe("telas", () => {
  // Classe fora da paleta (ex.: bg-blue-100, text-red-500) teria cor fixa e quebraria um dos temas.
  it("só usam cores que mudam com o tema", () => {
    const raiz = fileURLToPath(new URL("..", import.meta.url));
    const classe = /\b(?:bg|text|border(?:-[lrtbxy])?|ring|divide|fill|stroke|from|via|to|accent|caret|outline|placeholder|decoration)-([a-z]+-(?:50|[1-9]\d{2}))\b/g;
    const fora = readdirSync(raiz, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((f) => [...readFileSync(join(raiz, f), "utf8").matchAll(classe)].filter((m) => !((m[1] ?? "") in PALETA)).map((m) => `${f}: ${m[0]}`));
    expect(fora).toEqual([]);
  });
});
