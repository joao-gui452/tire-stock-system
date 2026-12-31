import { describe, expect, it } from "vitest";
import { criarBusca, type ProdutoBuscavel } from "./busca.js";
import { juntarAmperagem, juntarViscosidade, juntarVolume, medidaDePneu, zeroPorO } from "./medidas.js";

const p = (nome: string, extra: Partial<ProdutoBuscavel> = {}): ProdutoBuscavel => ({ nome, codigo: null, categoria: "Outros", atributos: {}, ...extra });
const acha = (q: string, lista: readonly ProdutoBuscavel[]): string[] => lista.filter(criarBusca(q)).map((x) => x.nome);

const ESCRITAS = ["1757013", "175/70 R13", "175 70 13", "175/70r13", "17570R13", "175-70-13", "175/70-13", "175/70ZR13", "175 / 70 R 13"];
const OUTRO = p("Pneu 185/65 R14");

describe("medida", () => {
  it("toda escrita acha toda escrita, no nome ou nas características", () => {
    for (const nome of ESCRITAS) for (const q of ESCRITAS) expect(acha(q, [p(`Pneu ${nome}`), OUTRO]), `${q} em ${nome}`).toEqual([`Pneu ${nome}`]);
    const semMedidaNoNome = p("Pirelli P400", { atributos: { largura: 175, perfil: 70, aro: 13 } });
    for (const q of [...ESCRITAS, "pirelli 1757013", "13 p400 175/70"]) expect(acha(q, [semMedidaNoNome, OUTRO]), q).toEqual(["Pirelli P400"]);
  });
  it("continua achando a cada letra digitada, em qualquer escrita", () => {
    for (const nome of ESCRITAS) {
      for (const q of ESCRITAS) for (let i = 1; i <= q.length; i++) expect(acha(q.slice(0, i), [p(`Pneu ${nome}`)]), `"${q.slice(0, i)}" em ${nome}`).toHaveLength(1);
    }
    expect(acha("17570", [p("Pneu 175/70 R13"), OUTRO])).toEqual(["Pneu 175/70 R13"]);
  });
  it("moto, utilitário, caminhão e 4x4", () => {
    const lista = ["Pneu 90/90-18", "Pneu 185 R14 C", "Pneu 185/65 R14", "Pneu 295/80 R22.5", "Pneu 10.00R20", "Pneu 31x10.50R15", "Pneu 275/40 R18", "Pneu 2.75-18"].map((n) => p(n));
    expect(acha("90/90 r18", lista)).toEqual(["Pneu 90/90-18"]);
    expect(acha("185r14", lista)).toEqual(["Pneu 185 R14 C", "Pneu 185/65 R14"]);
    for (const q of ["295/80 r22", "295/80 r22,5", "295/80r22.5"]) expect(acha(q, lista), q).toEqual(["Pneu 295/80 R22.5"]);
    expect(acha("1000r20", lista)).toEqual(["Pneu 10.00R20"]);
    expect(acha("31x10,5 r15", lista)).toEqual(["Pneu 31x10.50R15"]);
    expect(acha("2.75-18", lista)).toEqual(["Pneu 2.75-18"]);
  });
  it("produto com duas medidas é achado pelas duas", () => {
    for (const q of ["205/45 r17", "205/40 r17"]) expect(acha(q, [p("Pneu 2054517/2054017")]), q).toHaveLength(1);
  });
  it("código de fabricante, tamanho de peça e data não viram medida", () => {
    for (const t of ["AB1757013", "1757013A", "KR-1757013", "1757013-9", "FX17570R13B", "AB185R14", "1234567", "2145516", "7891757013000", "Parafuso 1.25x20", "Disjuntor 50/60 10A", "25/12/2026", "Óleo 12x18,90 20"]) {
      expect(medidaDePneu(t), t).toBeNull();
    }
    const lista = [p("Filtro KX1757013B"), p("Vela", { codigo: "1757013" }), p("Pneu 175/70 R13")];
    expect(acha("175/70 r13", lista)).toEqual(["Pneu 175/70 R13"]);
    // Os mesmos números, digitados sem sinal, continuam achando pelo código.
    expect(acha("1757013", lista)).toHaveLength(3);
    expect(acha("kx1757013b", lista)).toEqual(["Filtro KX1757013B"]);
  });
});

describe("viscosidade, amperagem e aro", () => {
  const oleos = [p("Óleo 5W-30 sintético"), p("Óleo 15W30"), p("Lubrax", { atributos: { viscosidade: "5W-30" } }), p("Filtro de óleo")];
  it("5w30 em qualquer escrita, inclusive pela metade, sem confundir com 15w30", () => {
    for (const q of ["5w30", "5W-30", "5w 30", "5 w 30", "5w", "5w-", "5w3", "5w-3"]) expect(acha(q, oleos), q).toEqual(["Óleo 5W-30 sintético", "Lubrax"]);
    expect(acha("oleo 5w30", oleos)).toEqual(["Óleo 5W-30 sintético"]);
    expect(acha("w80", [p("Óleo 80W")])).toHaveLength(1);
    expect(acha("80w", [p("Óleo W80")])).toHaveLength(1);
  });
  it("só junta grau que existe", () => {
    expect(["5W - 30", "05w30", "85W-140", "Lâmpada 5W 10 un"].map(juntarViscosidade)).toEqual(["5W30", "5w30", "85W140", "Lâmpada 5W 10 un"]);
  });
  it("60, 60a, 60ah e 60 ah, sem confundir com 160", () => {
    const baterias = [p("Bateria Moura 60A"), p("Bateria Heliar 60 Ah"), p("Bateria Zetta", { atributos: { amperagem: 60 } }), p("Bateria 160A")];
    for (const q of ["60a", "60ah", "60 ah", "bateria 60AH"]) expect(acha(q, baterias), q).toHaveLength(3);
    expect(juntarAmperagem("bateria 2 a 300")).toBe("bateria 2 a 300");
  });
  it("aro pela característica ou pela medida", () => {
    const lista = [p("Pneu 175/70 R13"), p("Câmara de ar Tortuga", { atributos: { aro: 13 } }), p("Pneu 135/80 R14")];
    for (const q of ["aro 13", "aro13", "r13"]) expect(acha(q, lista), q).toEqual(["Pneu 175/70 R13", "Câmara de ar Tortuga"]);
  });
});

describe("palavras", () => {
  const lista = [p("Câmara de ar 13 (MG-17)", { codigo: "CX-9" }), p("Óleo 100% sintético", { atributos: { marca: "Lubrax", volume: 1.5 } })];
  it("qualquer ordem, sem acento nem caixa, no nome, no código e nas características", () => {
    for (const q of ["13 CAMARA", "camara mg-17", "cx-9 câmara", "  ar   (mg-17) "]) expect(acha(q, lista), q).toEqual(["Câmara de ar 13 (MG-17)"]);
    for (const q of ["lubrax oleo", "sintetico 1,5", "100%"]) expect(acha(q, lista), q).toEqual(["Óleo 100% sintético"]);
    expect(acha("camara lubrax", lista)).toEqual([]);
  });
  it("vazio traz tudo; sinal solto procura o próprio sinal", () => {
    expect(acha("  ", lista)).toHaveLength(2);
    expect(acha("%", lista)).toHaveLength(1);
    expect(acha("camara - 13", lista)).toHaveLength(1);
  });
  it("texto enorme não trava", () => {
    const antes = performance.now();
    for (const t of ["1".repeat(5000), "175 ".repeat(2000), " ".repeat(5000) + "175", "5w ".repeat(2000), "175/70".repeat(1000)]) criarBusca(t)(p(t.slice(0, 5000)));
    expect(performance.now() - antes).toBeLessThan(1000);
  });
});

describe("letra e número, volume e código", () => {
  it("DOT-4, DOT4 e DOT 4 se acham nos três sentidos", () => {
    const escritas = ["DOT-4", "DOT4", "DOT 4"];
    for (const nome of escritas) for (const q of [...escritas, "dot"]) expect(acha(q, [p(`Fluido de freio ${nome}`), p("Fluido DOX")]), `${q} em ${nome}`).toHaveLength(1);
    for (const q of ["dot4", "dot-4"]) expect(acha(q, [p("Fluido DOT 3 400 ml"), p("Fluido DOT-5.1")]), q).toEqual([]);
    for (const q of ["mg17", "mg-17", "mg 17"]) expect(acha(q, [p("Câmara 17 (MG-17)"), p("Câmara RG-17")]), q).toHaveLength(1);
    // O número solto não gruda no meio de outra palavra.
    expect(acha("a60", [p("Bateria Moura 60")])).toEqual([]);
  });
  it("volume com e sem espaço", () => {
    for (const nome of ["300ml", "300 ml", "300 ML"]) for (const q of ["300ml", "300 ml", "300m", "300 m"]) expect(acha(q, [p(`Spray ${nome}`), p("Spray 1300ml")]).length, `${q} em ${nome}`).toBeGreaterThan(0);
    expect(acha("300ml", [p("Spray 1300ml")])).toEqual([]);
    const litros = ["Óleo 1L", "Óleo 1 L", "Óleo 1lt", "Óleo 1 litro"].map((n) => p(n));
    for (const q of ["1l", "1 L", "1lt", "1 lt", "1 litro", "1 litr"]) expect(acha(q, [...litros, p("Óleo 5 L"), p("Óleo 1,5L")]), q).toHaveLength(4);
    expect(acha("1 l", [p("Óleo", { atributos: { volume: 1 } }), p("Spray", { atributos: { volume: 300 } })])).toEqual(["Óleo"]);
    expect(["aro 13 l", "175/70 R13", "1,5 L", "12x1L"].map(juntarVolume)).toEqual(["aro 13 l", "175/70 R13", "1,5l", "12x1L"]);
  });
  it("letra O e zero no código, nos dois sentidos, no nome ou no código", () => {
    for (const [cadastro, q] of [["WOB123", "W0B123"], ["W0B123", "WOB123"], ["WOB-123", "w0b123"], ["WOB 123", "w0b-123"]] as const) {
      for (const produto of [p(`Filtro ${cadastro}`), p("Filtro", { codigo: cadastro })]) {
        for (let i = 1; i <= q.length; i++) if (q[i - 1] !== "-") expect(acha(q.slice(0, i), [produto]), `"${q.slice(0, i)}" em ${cadastro}`).toHaveLength(1);
      }
    }
    expect(acha("w0b123", [p("Filtro WAB123")])).toEqual([]);
  });
  it("O e zero não mexem em medida, viscosidade, amperagem, volume nem palavra comum", () => {
    for (const t of ["0w20", "0w-20", "100a", "100ah", "500ml", "10.00r20", "175/70r13", "oleo", "100"]) expect(zeroPorO(t)).toBe(t);
    const lista = [p("Óleo 0W-20"), p("Óleo 10W-40"), p("Óleo 20W-50"), p("Bateria 100A"), p("Bateria 60A")];
    expect(acha("0w20", lista)).toEqual(["Óleo 0W-20"]);
    expect(acha("0w", lista)).toEqual(["Óleo 0W-20"]);
    expect(acha("100a", lista)).toEqual(["Bateria 100A"]);
    expect(acha("100", [p("Filtro KOO1OOB")])).toEqual([]);
  });
});

describe("categoria", () => {
  const lista = [
    p("1757013 (titanio)", { categoria: "Pneu" }), p("Pneu 1756514", { categoria: "Pneu", codigo: "PN-1" }), p("5w30 marca", { categoria: "Óleo" }), p("Tortuga 13", { categoria: "Câmara de ar" }),
    p("Refil KX17", { categoria: "Filtro", codigo: "OLE-9" }),
  ];
  it("completa o que o nome não diz", () => {
    for (const q of ["pneu titanio", "pneus titanio", "pne tita", "pneu 175/70 r13"]) expect(acha(q, lista), q).toEqual(["1757013 (titanio)"]);
    expect(acha("oleo 5w30", lista)).toEqual(["5w30 marca"]);
    expect(acha("camara de ar 13", lista)).toEqual(["Tortuga 13"]);
    expect(acha("pneu", lista)).toHaveLength(2);
  });
  it("código não traz a categoria inteira", () => {
    expect(acha("pn-1", lista)).toEqual(["Pneu 1756514"]);
    expect(acha("pn", lista)).toEqual(["Pneu 1756514"]);
    expect(acha("ole-9", lista)).toEqual(["Refil KX17"]);
    expect(acha("kx17", lista)).toEqual(["Refil KX17"]);
    expect(acha("oleo kx17", lista)).toEqual([]);
  });
});
