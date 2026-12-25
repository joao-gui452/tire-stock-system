import { describe, expect, it } from "vitest";
import type { Categoria, CategoriaAtributo, Produto } from "@borracharia/shared";
import { celulaEmFalta, faltasDoProduto, hrefCompletar, produtosIncompletos, voltaDoProduto } from "./cadastros-incompletos";
import { montarAbas, produtosDaAba } from "./categorias";

const attr = (chave: string, extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo => ({
  id: chave, chave, rotulo: chave.toUpperCase(), tipo: "texto", opcoes: null, sufixo: null, obrigatorio: false, ordem: 1, ativo: true, ...extra,
});
const cat = (id: string, atributos: CategoriaAtributo[], extra: Partial<Categoria> = {}): Categoria => ({ id, nome: id, grupo: null, ordem: 1, ativa: true, totalProdutos: 0, atributos, ...extra });
const prod = (nome: string, extra: Partial<Produto> = {}): Produto => ({
  id: nome, nome, codigo: null, categoria: "c", categoriaId: "c", atributos: {}, medida: null, veiculo: null, unidade: "un", fornecedorId: null,
  custo: 10, precoTabela: 20, estoqueMinimo: 0, ativo: true, saldo: 1, margem: 0.5, pendencias: [], ...extra,
});
const chaves = (p: Produto, c?: Categoria) => faltasDoProduto(p, c).map((f) => f.chave);

describe("faltasDoProduto", () => {
  it("completo, sem fornecedor e sem código: nada falta", () => {
    expect(chaves(prod("x", { atributos: { cor: "azul" } }), cat("c", [attr("cor")]))).toEqual([]);
  });
  it("preço, custo e atributos ativos vazios, com o rótulo da categoria", () => {
    const p = prod("x", { custo: null, precoTabela: null, pendencias: ["CUSTO", "PRECO"], atributos: { a: null, b: "  " } });
    expect(faltasDoProduto(p, cat("c", [attr("a"), attr("b"), attr("d", { rotulo: "Amperagem" }), attr("oculto", { ativo: false })]))).toEqual([
      { chave: "preco", rotulo: "Preço" }, { chave: "custo", rotulo: "Custo" },
      { chave: "attr:a", rotulo: "A" }, { chave: "attr:b", rotulo: "B" }, { chave: "attr:d", rotulo: "Amperagem" },
    ]);
  });
  it("0 e \"não\" são valores", () => {
    expect(chaves(prod("x", { atributos: { n: 0, l: "não" } }), cat("c", [attr("n", { tipo: "numero" }), attr("l", { tipo: "lista", opcoes: ["sim", "não"] })]))).toEqual([]);
  });
  it("custo escondido por permissão (nulo sem pendência) não é falta", () => {
    expect(chaves(prod("x", { custo: null, margem: null }), cat("c", []))).toEqual([]);
  });
  it("sem a categoria na lista, só preço e custo contam", () => {
    expect(chaves(prod("x", { pendencias: ["PRECO"] }))).toEqual(["preco"]);
  });
});

describe("produtosIncompletos", () => {
  const categorias = [cat("c", [attr("a"), attr("b")]), cat("oculta", [attr("a")], { ativa: false })];
  it("só incompletos: com estoque primeiro, depois mais faltas, depois nome", () => {
    const lista = produtosIncompletos([
      prod("zerado", { saldo: 0, pendencias: ["CUSTO", "PRECO"] }),
      prod("item 10"), prod("item 2"),
      prod("completo", { atributos: { a: "1", b: "2" } }),
      prod("tres", { pendencias: ["CUSTO"] }),
    ], categorias);
    expect(lista.map((p) => [p.nome, p.faltas.length])).toEqual([["tres", 3], ["item 2", 2], ["item 10", 2], ["zerado", 4]]);
  });
  it("produto de categoria oculta conta no total (Todos), mesmo sem aba própria", () => {
    const lista = produtosIncompletos([prod("x"), prod("y", { categoriaId: "oculta" })], categorias);
    const abas = montarAbas(categorias);
    expect(produtosDaAba(lista, null)).toHaveLength(2);
    expect(abas.map((a) => produtosDaAba(lista, a).length)).toEqual([1]);
  });
});

it("celulaEmFalta: a coluna do que falta, e a medida quando falta largura ou aro", () => {
  const [p] = produtosIncompletos([prod("x", { atributos: { aro: 13 } })], [cat("c", [attr("aro"), attr("largura")])]);
  expect(p && ["attr:largura", "medida", "attr:aro", "preco", "attr:de-outra"].map((c) => celulaEmFalta(p, c))).toEqual([true, true, false, false, false]);
});

describe("ida e volta", () => {
  it("volta à lista de incompletos com a mesma aba e filtros", () => {
    const href = hrefCompletar("1", "tipo=abc&q=moura&falta=Pre%C3%A7o&falta=Custo");
    const { pathname, search } = new URL(href, "http://loja");
    expect(pathname).toBe("/produtos/1");
    expect(voltaDoProduto(search)).toEqual({ href: "/produtos/incompletos?tipo=abc&q=moura&falta=Pre%C3%A7o&falta=Custo", rotulo: "Cadastros incompletos", completando: true });
    expect(voltaDoProduto(new URL(hrefCompletar("1", ""), "http://loja").search).href).toBe("/produtos/incompletos");
  });
  it("quem veio de /produtos continua voltando para lá", () => {
    expect(voltaDoProduto("tipo=abc")).toEqual({ href: "/produtos?tipo=abc", rotulo: "Produtos", completando: false });
    expect(voltaDoProduto("").href).toBe("/produtos");
  });
});
