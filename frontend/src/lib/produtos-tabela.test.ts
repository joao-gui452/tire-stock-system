import { describe, expect, it } from "vitest";
import type { Categoria, CategoriaAtributo, Produto } from "@borracharia/shared";
import { colunasDasCategorias, filtrarProdutos } from "./produtos-tabela";
import { comUnidade, ordenar } from "./tabela-planilha";

const attr = (chave: string, extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo => ({
  id: chave, chave, rotulo: chave, tipo: "numero", opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true, ...extra,
});
const cat = (id: string, atributos: CategoriaAtributo[]): Categoria => ({ id, nome: id, grupo: "G", ordem: 1, ativa: true, totalProdutos: 0, atributos });
const prod = (nome: string, extra: Partial<Produto> = {}): Produto => ({
  id: nome, nome, codigo: null, categoria: "a", categoriaId: "a", atributos: {}, atributosNa: [], medida: null, veiculo: null, unidade: "un", fornecedorId: null,
  custo: null, precoTabela: null, estoqueMinimo: 2, ativo: true, saldo: 5, margem: null, pendencias: [], ...extra,
});

describe("filtrarProdutos", () => {
  const lista = [prod("Câmara de ar 13"), prod("Óleo", { codigo: "OL-1", saldo: 2 })];
  it("busca por nome ou código, sem acento", () => {
    expect(filtrarProdutos(lista, { q: " camara ", abaixoMinimo: false }).map((p) => p.nome)).toEqual(["Câmara de ar 13"]);
    expect(filtrarProdutos(lista, { q: "ol-1", abaixoMinimo: false }).map((p) => p.nome)).toEqual(["Óleo"]);
  });
  it("acha pelas palavras em qualquer ordem e pela medida, com ou sem os sinais", () => {
    const pneus = [prod("Pneu Pirelli P400", { medida: "175/70 R13", atributos: { largura: 175, perfil: 70, aro: 13 } }), prod("Pneu Moura 185/65 R15")];
    const nomes = (q: string) => filtrarProdutos(pneus, { q }).map((p) => p.nome);
    for (const q of ["pneu 175", "175/70 pirelli", "1757013", "175 70 13"]) expect(nomes(q), q).toEqual(["Pneu Pirelli P400"]);
    expect(nomes("pirelli 185")).toEqual([]);
  });
  it("abaixo do mínimo inclui o que está exatamente no mínimo", () => {
    expect(filtrarProdutos(lista, { q: "", abaixoMinimo: true }).map((p) => p.nome)).toEqual(["Óleo"]);
  });
});

describe("colunasDasCategorias", () => {
  it("categoria única: só os atributos ativos, com unidade", () => {
    const cols = colunasDasCategorias([cat("a", [attr("amperagem", { sufixo: " A" }), attr("velho", { ativo: false })])]);
    expect(cols.map((c) => [c.chave, c.sufixo])).toEqual([["attr:amperagem", " A"]]);
  });
  it("grupo: Medida, Tipo e atributos unidos pela chave", () => {
    const pneu = [attr("aro"), attr("largura")];
    const cols = colunasDasCategorias([cat("a", pneu), cat("b", [...pneu, attr("borracha", { tipo: "texto" })])]);
    expect(cols.map((c) => c.chave)).toEqual(["medida", "tipo", "attr:aro", "attr:largura", "attr:borracha"]);
  });
  it("unidades diferentes vão na célula; valor oculto na categoria do produto não aparece", () => {
    const cols = colunasDasCategorias([cat("a", [attr("peso", { sufixo: " g" })]), cat("b", [attr("peso", { sufixo: " kg" })]), cat("c", [attr("peso", { ativo: false })])]);
    const peso = cols.find((c) => c.chave === "attr:peso");
    expect(peso?.sufixo).toBeUndefined();
    const valor = (categoriaId: string) => peso?.valor(prod("x", { categoriaId, atributos: { peso: 1.5 } }));
    expect([valor("a"), valor("b"), valor("c")]).toEqual(["1,5 g", "1,5 kg", null]);
  });
  it("dispensado aparece como \"Não se aplica\", só na categoria que tem a característica", () => {
    const [col] = colunasDasCategorias([cat("a", [attr("perfil", { sufixo: "%" })])]);
    expect(col?.valor(prod("x", { atributosNa: ["perfil"] }))).toBe("Não se aplica");
    expect(col?.valor(prod("x", { atributosNa: ["perfil"], categoriaId: "b" }))).toBeNull();
    expect([comUnidade("Não se aplica", "%"), comUnidade("70", "%"), comUnidade(3, undefined)]).toEqual(["Não se aplica", "70%", "3"]);
  });
  it("número ordena como número", () => {
    const [col] = colunasDasCategorias([cat("a", [attr("n")])]);
    const linhas = [100, 9.5, 60].map((n) => prod(String(n), { atributos: { n } }));
    expect(col && ordenar(linhas, col, "asc").map((p) => p.nome)).toEqual(["9.5", "60", "100"]);
  });
});
