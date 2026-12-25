import { describe, expect, it } from "vitest";
import { FILTROS_VAZIOS, colunaFiltrada, filtrar, ordenar, temFiltro, valoresDaColuna, type ColunaDados } from "./tabela-planilha";

interface Linha { nome: string; aro: string | null; lucro: number; margem: number | null; medida: string }

const LINHAS: Linha[] = [
  { nome: "A", aro: "13", lucro: 300, margem: 0.33, medida: "175/70 R13" },
  { nome: "B", aro: "13", lucro: 100, margem: 0.25, medida: "175/70 R13" },
  { nome: "C", aro: "15", lucro: 500, margem: 0.4, medida: "205/65 R15" },
  { nome: "D", aro: null, lucro: 50, margem: null, medida: "" },
];

const nome: ColunaDados<Linha> = { chave: "nome", rotulo: "Produto", tipo: "texto", valor: (l) => l.nome };
const aro: ColunaDados<Linha> = { chave: "aro", rotulo: "Aro", tipo: "texto", valor: (l) => l.aro };
const lucro: ColunaDados<Linha> = { chave: "lucro", rotulo: "Lucro", tipo: "moeda", valor: (l) => l.lucro };
const margem: ColunaDados<Linha> = { chave: "margem", rotulo: "Margem", tipo: "percentual", valor: (l) => l.margem };
const COLUNAS = [nome, aro, lucro, margem];

const nomes = (ls: Linha[]) => ls.map((l) => l.nome);

describe("filtrar", () => {
  it("seleção múltipla de valores por coluna", () => {
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, valores: { aro: ["13"] } }))).toEqual(["A", "B"]);
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, valores: { aro: ["13", "15"] } }))).toEqual(["A", "B", "C"]);
    expect(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, valores: { aro: [] } })).toHaveLength(0);
  });
  it("combina colunas (E entre colunas, OU dentro da coluna)", () => {
    expect(nomes(filtrar(LINHAS, COLUNAS, { valores: { aro: ["13"], nome: ["B", "C"] }, faixas: {} }))).toEqual(["B"]);
  });
  it('(vazio) casa células sem valor', () => {
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, valores: { aro: [""] } }))).toEqual(["D"]);
  });
  it("faixa mínimo/máximo; vírgula aceita; percentual em %", () => {
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, faixas: { lucro: { min: "100", max: "300" } } }))).toEqual(["A", "B"]);
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, faixas: { lucro: { min: "299,5", max: "" } } }))).toEqual(["A", "C"]);
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, faixas: { margem: { min: "30", max: "" } } }))).toEqual(["A", "C"]);
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, faixas: { lucro: { min: "", max: "100" } } }))).toEqual(["B", "D"]);
  });
  it("valor vazio não passa por faixa; faixa em branco não filtra", () => {
    expect(nomes(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, faixas: { margem: { min: "0", max: "" } } }))).toEqual(["A", "B", "C"]);
    expect(filtrar(LINHAS, COLUNAS, { ...FILTROS_VAZIOS, faixas: { margem: { min: " ", max: "" } } })).toHaveLength(4);
  });
});

describe("temFiltro / colunaFiltrada", () => {
  it("detecta filtros ativos", () => {
    expect(temFiltro(FILTROS_VAZIOS)).toBe(false);
    expect(temFiltro({ valores: {}, faixas: { lucro: { min: "", max: "" } } })).toBe(false);
    const f = { valores: { aro: ["13"] }, faixas: { lucro: { min: "5", max: "" } } };
    expect(temFiltro(f)).toBe(true);
    expect(colunaFiltrada(f, aro)).toBe(true);
    expect(colunaFiltrada(f, lucro)).toBe(true);
    expect(colunaFiltrada(f, margem)).toBe(false);
    expect(colunaFiltrada(f, nome)).toBe(false);
  });
});

describe("valoresDaColuna", () => {
  it("distintos, em ordem natural, vazio por último", () => {
    expect(valoresDaColuna(LINHAS, aro)).toEqual(["13", "15", ""]);
    expect(valoresDaColuna([{ ...LINHAS[0]!, aro: "100" }, { ...LINHAS[0]!, aro: "60" }], aro)).toEqual(["60", "100"]);
  });
});

describe("ordenar", () => {
  it("numérico e texto, nos dois sentidos, sem mutar", () => {
    expect(nomes(ordenar(LINHAS, lucro, "desc"))).toEqual(["C", "A", "B", "D"]);
    expect(nomes(ordenar(LINHAS, nome, "desc"))).toEqual(["D", "C", "B", "A"]);
    expect(nomes(LINHAS)).toEqual(["A", "B", "C", "D"]);
  });
  it("vazios sempre no fim", () => {
    expect(ordenar(LINHAS, margem, "desc").at(-1)?.nome).toBe("D");
    expect(ordenar(LINHAS, margem, "asc").at(-1)?.nome).toBe("D");
  });
  it("usa a chave `ordem` da coluna quando existe", () => {
    const porMedida: ColunaDados<Linha> = { chave: "m", rotulo: "Medida", tipo: "texto", valor: (l) => l.medida, ordem: (l) => (l.medida ? l.lucro : null) };
    expect(nomes(ordenar(LINHAS, porMedida, "asc"))).toEqual(["B", "A", "C", "D"]);
  });
});

describe("célula com vários valores", () => {
  const faltas: ColunaDados<{ f: string[] }> = { chave: "f", rotulo: "Falta", tipo: "texto", valor: (l) => l.f.join(", "), valores: (l) => l.f };
  const linhas = [{ f: ["Custo", "Aro"] }, { f: ["Custo"] }, { f: ["Preço"] }];
  it("lista cada valor uma vez", () => expect(valoresDaColuna(linhas, faltas)).toEqual(["Aro", "Custo", "Preço"]));
  it("passa quem tem ao menos um dos marcados", () => {
    expect(filtrar(linhas, [faltas], { valores: { f: ["Aro", "Preço"] }, faixas: {} })).toEqual([linhas[0], linhas[2]]);
  });
});
