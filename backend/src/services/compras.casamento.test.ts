import { describe, expect, it } from "vitest";
import { casar as casarPreparado, prepararProdutos, type ProdutoParaCasar } from "./compras.casamento.js";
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
const produtos: ProdutoParaCasar[] = nomes.map((nome, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, nome, codigo: null, atributos: {}, saldo: i, custo: null }));
const casar = (termo: string, lista: ProdutoParaCasar[]) => casarPreparado(termo, prepararProdutos(lista));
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

describe("casar pelas características e pela escrita única", () => {
  const p = (nome: string, extra: Partial<ProdutoParaCasar> = {}): ProdutoParaCasar => ({ id: nome, nome, codigo: null, atributos: {}, saldo: 1, custo: null, ...extra });
  const oferecidos = (r: ReturnType<typeof casar>) => [r.melhor, ...r.alternativas].flatMap((c) => (c ? [c.nome] : []));
  const filtros = [p("Filtro de óleo"), p("Filtro de óleo blindado Carro"), p("Filtro óleo 5W30 kit")];

  it("óleo nunca oferece filtro de óleo, nem quando não há óleo no cadastro", () => {
    for (const termo of ["óleo 5w30", "oleo 5W-30", "óleo", "óleo motor 5w30 sintético", "litro óleo 5w30"]) {
      expect(oferecidos(casar(termo, filtros)), termo).toEqual([]);
      expect(oferecidos(casar(termo, [...filtros, p("Óleo motor 5W-30 sintético Lubrax 1 L")])), termo).toEqual(["Óleo motor 5W-30 sintético Lubrax 1 L"]);
    }
  });
  it("filtro de óleo não oferece óleo, mesmo com erro de digitação", () => {
    for (const termo of ["filtro de óleo", "fitro de oleo"]) expect(oferecidos(casar(termo, [p("Óleo litro 20w50"), p("Filtro de óleo")])), termo).toEqual(["Filtro de óleo"]);
  });
  it("viscosidade em qualquer escrita; outra viscosidade não é oferecida como a certa", () => {
    for (const nome of ["Óleo 5W-30", "Óleo 5w30", "ÓLEO 5W 30"]) expect(casar("óleo 5w30", [p(nome), p("Óleo 15W30"), p("Óleo 20W50")])).toMatchObject({ status: "RESOLVIDA", melhor: { nome } });
    expect(casar("óleo 5w30", [p("Óleo 15W30"), p("Óleo 20W50")])).toMatchObject({ status: "NAO_ENCONTRADA", melhor: null });
  });
  it("usa medida, viscosidade e amperagem das características quando o nome não diz", () => {
    const cadastro = [
      p("Pneu Pirelli P400", { atributos: { largura: 175, perfil: 70, aro: 13 } }), p("Óleo Lubrax", { atributos: { viscosidade: "5W-30" } }), p("Bateria Moura", { atributos: { amperagem: 60 } }),
    ];
    expect(casar("pneu 175/70 r13", cadastro).melhor?.nome).toBe("Pneu Pirelli P400");
    expect(casar("óleo 5w30", cadastro).melhor?.nome).toBe("Óleo Lubrax");
    expect(casar("bateria 60ah", cadastro).melhor?.nome).toBe("Bateria Moura");
  });
  it("código digitado inteiro resolve; dois candidatos iguais pedem confirmação", () => {
    expect(casar("ol-17", [p("Óleo A", { codigo: "OL-17" }), p("Óleo B")])).toMatchObject({ status: "RESOLVIDA", melhor: { nome: "Óleo A" } });
    expect(casar("óleo 5w30", [p("Óleo 5W-30 Lubrax"), p("Óleo 5W-30 Mobil")]).status).toBe("AMBIGUA");
    expect(casar("pneu 1757013", [p("Pneu 175/70 R13 Pirelli P400"), p("Pneu 175/70 R13 Goodyear Direction")]).status).toBe("AMBIGUA");
  });
});

describe("escrita única na lista: DOT, volume e código", () => {
  const p = (nome: string, codigo: string | null = null): ProdutoParaCasar => ({ id: nome, nome, codigo, atributos: {}, saldo: 1, custo: null });
  it("casa nos dois sentidos", () => {
    for (const [termo, nome] of [["fluido dot4", "Fluido DOT 4"], ["fluido dot-4", "Fluido DOT4"], ["spray 300ml", "Spray 300 ml"], ["filtro w0b123", "Filtro WOB123"]] as const) {
      expect(casar(termo, [p(nome), p("Fluido DOT 3"), p("Spray 500 ml")]), termo).toMatchObject({ status: "RESOLVIDA", melhor: { nome } });
    }
    expect(casar("wob123", [p("Filtro blindado", "W0B123")])).toMatchObject({ status: "RESOLVIDA" });
  });
  it("filtro da categoria Óleo continua fora de óleo 5w30", () => {
    expect(casar("óleo 5w30", [p("Filtro óleo W0B123"), p("Filtro de óleo 1 L")])).toMatchObject({ melhor: null, alternativas: [] });
  });
});

describe("medida e viscosidade não viram quantidade", () => {
  it.each([
    ["2x pneu 90/90-18", "pneu 90/90R18", 2],
    ["31x10.50R15", "31/10.5R15", 1],
    ["4x 31x10.50 R15", "31/10.5R15", 4],
    ["185 R14 x4", "185R14", 4],
    ["4x175 70 13", "1757013", 4],
    ["óleo 5w - 30", "óleo 5w30", 1],
    ["óleo 5W-30 - 6", "óleo 5W30", 6],
  ])("%s", (textoOriginal, termo, quantidade) => expect(parsearLinha({ linha: 1, textoOriginal })).toMatchObject({ termo, quantidade }));
});
