import { describe, expect, it } from "vitest";
import { casar, type ProdutoParaCasar } from "./compras.casamento.js";
import { canonizarMedidas, interpretarTexto, parseValor, parsearLinha, separarLinhas } from "./compras.parser.js";

const nomes = [
  "Pneu 1757013",
  "Pneu 1757013 (Remold)",
  "1757013 (titanio)",
  "Pneu 1756014",
  "Pneu 1756014 (Remold)",
  "Pneu 20570r15",
  "Pneu 2054517/2054017",
  "Bateria Moura 60A",
  "Bateria Moura 100A",
  "Bateria MaxFor 60A",
  "Bateria Kraft 60A",
  "Câmara de ar 13",
  "Câmara de ar 14",
  "Câmara de ar 17",
  "Câmara de ar 17 (MG-17)",
  "Câmara de ar 17 (RG-17)",
  "Câmara de ar 18",
  "Óleo litro 20w50",
  "Caixa de óleo 20W50 (Caixa 12)",
  "15w40 lubrax",
  "Filtro de óleo Blindado (Ford e VW)",
  "Filtro de óleo Blindado (Linha GM)",
];
const produtos: ProdutoParaCasar[] = nomes.map((nome, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, nome, saldo: i, custo: null }));
const nomeDe = (r: ReturnType<typeof casar>) => r.melhor?.nome ?? null;

describe("canonizarMedidas", () => {
  it.each([
    ["175/70 R13", "1757013"],
    ["175/70R13", "1757013"],
    ["175 70 13", "1757013"],
    ["1757013", "1757013"],
    ["20570r15", "2057015"],
    ["Pneu 205/60 ZR16 novo", "Pneu 2056016 novo"],
  ])("%s → %s", (entrada, esperado) => expect(canonizarMedidas(entrada)).toBe(esperado));

  it("não mexe em números que não são medida", () => {
    expect(canonizarMedidas("Câmara de ar 14")).toBe("Câmara de ar 14");
    expect(canonizarMedidas("Bateria 100A 60A")).toBe("Bateria 100A 60A");
    expect(canonizarMedidas("óleo 20W50")).toBe("óleo 20W50");
  });
});

describe("parseValor", () => {
  it.each([
    ["250", 250],
    ["250,50", 250.5],
    ["1.250,50", 1250.5],
    ["1.250", 1250],
    ["18.9", 18.9],
  ])("%s → %s", (entrada, esperado) => expect(parseValor(entrada)).toBe(esperado));
});

describe("parsearLinha", () => {
  const p = (t: string) => {
    const { termo, quantidade, quantidadeAssumida, custoUnitario } = parsearLinha({ linha: 1, textoOriginal: t });
    return { termo, quantidade, quantidadeAssumida, custoUnitario };
  };

  it("quantidade no início com x", () => expect(p("4x 1757013")).toEqual({ termo: "1757013", quantidade: 4, quantidadeAssumida: false, custoUnitario: null }));
  it("quantidade no início sem x e medida com barra", () => expect(p("4 pneu 175/70 r13")).toMatchObject({ termo: "pneu 1757013", quantidade: 4 }));
  it("quantidade no fim após hífen", () => expect(p("bateria moura 60A - 2")).toMatchObject({ termo: "bateria moura 60A", quantidade: 2 }));
  it("quantidade colada na unidade", () => expect(p("2un câmara de ar 14")).toMatchObject({ termo: "câmara de ar 14", quantidade: 2 }));
  it("quantidade no fim com x", () => expect(p("câmara de ar 14 x3")).toMatchObject({ termo: "câmara de ar 14", quantidade: 3 }));
  it("quantidade no fim com unidade", () => expect(p("óleo litro 20w50 5 un")).toMatchObject({ termo: "óleo litro 20w50", quantidade: 5 }));
  it("custo com @ e vírgula", () => expect(p("3x óleo litro 20w50 @ 18,90")).toMatchObject({ termo: "óleo litro 20w50", quantidade: 3, custoUnitario: 18.9 }));
  it("custo com R$", () => expect(p("2 bateria moura 60A a R$ 1.250,00")).toMatchObject({ termo: "bateria moura 60A", quantidade: 2, custoUnitario: 1250 }));
  it("sem quantidade assume 1", () => expect(p("câmara de ar 14")).toEqual({ termo: "câmara de ar 14", quantidade: 1, quantidadeAssumida: true, custoUnitario: null }));
  it("número final de produto não vira quantidade", () => expect(p("Câmara de ar 17")).toMatchObject({ termo: "Câmara de ar 17", quantidade: 1, quantidadeAssumida: true }));
  it("só a medida não vira quantidade", () => expect(p("175/70 r13")).toMatchObject({ termo: "1757013", quantidade: 1, quantidadeAssumida: true }));
  it("ignora marcador de lista", () => expect(p("- 6x 1756014")).toMatchObject({ termo: "1756014", quantidade: 6 }));
  it("maiúsculas e X maiúsculo", () => expect(p("4X 175/70R13")).toMatchObject({ termo: "1757013", quantidade: 4 }));
});

describe("separarLinhas", () => {
  it("ignora vazias e aceita ponto e vírgula", () => {
    const l = separarLinhas("4x 1757013\n\n  \n2x câmara de ar 14; 1 bateria moura 60A\n-\n");
    expect(l.map((x) => x.textoOriginal)).toEqual(["4x 1757013", "2x câmara de ar 14", "1 bateria moura 60A"]);
    expect(l.map((x) => x.linha)).toEqual([1, 4, 4]);
  });
  it("interpretarTexto junta tudo", () => expect(interpretarTexto("4x 1757013\n2 câmara de ar 14")).toHaveLength(2));
});

describe("casar", () => {
  it("medida colada casa com o pneu novo (não remold nem titânio)", () => {
    const r = casar("1757013", produtos);
    expect(nomeDe(r)).toBe("Pneu 1757013");
    expect(r.status).toBe("RESOLVIDA");
  });
  it("medida com barra casa igual", () => expect(nomeDe(casar(parsearLinha({ linha: 1, textoOriginal: "175/70 r13" }).termo, produtos))).toBe("Pneu 1757013"));
  it("remold é escolhido quando dito", () => expect(nomeDe(casar("pneu 175/70 r13 remold", produtos))).toBe("Pneu 1757013 (Remold)"));
  it("medida escrita como 205/70 r15 casa com 20570r15", () => expect(nomeDe(casar("205/70 r15", produtos))).toBe("Pneu 20570r15"));
  it("bateria por marca e amperagem", () => {
    const r = casar("bateria moura 60A", produtos);
    expect(nomeDe(r)).toBe("Bateria Moura 60A");
    expect(r.status).toBe("RESOLVIDA");
  });
  it("sem a marca fica ambíguo e oferece as alternativas", () => {
    const r = casar("bateria 60A", produtos);
    expect(r.status).toBe("AMBIGUA");
    expect(r.alternativas.length).toBeGreaterThanOrEqual(2);
  });
  it("nome exato vence variantes parecidas", () => {
    const r = casar("câmara de ar 17", produtos);
    expect(nomeDe(r)).toBe("Câmara de ar 17");
    expect(r.status).toBe("RESOLVIDA");
  });
  it("tolera acento, caixa e erro de digitação", () => {
    expect(nomeDe(casar("CAMARA DE AR 14", produtos))).toBe("Câmara de ar 14");
    expect(nomeDe(casar("bateria mora 60a", produtos))).toBe("Bateria Moura 60A");
  });
  it("medida inexistente não casa com outro pneu", () => {
    const r = casar("pneu 2656018", produtos);
    expect(r.status).toBe("NAO_ENCONTRADA");
    expect(r.melhor).toBeNull();
  });
  it("texto sem sentido não é encontrado", () => expect(casar("xyzzy qwerty", produtos).status).toBe("NAO_ENCONTRADA"));
  it("termo vazio não é encontrado", () => expect(casar("", produtos).status).toBe("NAO_ENCONTRADA"));
  it("óleo 15w40 lubrax", () => expect(nomeDe(casar("15w40 lubrax", produtos))).toBe("15w40 lubrax"));
});
