import { describe, expect, it } from "vitest";
import type { Categoria, CategoriaAtributo, Produto, ProdutoInput } from "@borracharia/shared";
import { atributosParaExibir, camposDaCategoria, errosDosAtributos, marcasDaCategoria, montarAtributos, montarPatch, mudouAtributos } from "./produto-atributos";

const attr = (chave: string, tipo: CategoriaAtributo["tipo"], extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo => ({
  id: chave, chave, rotulo: chave, tipo, opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true, ...extra,
});
const PNEU = [attr("aro", "numero"), attr("largura", "numero"), attr("perfil", "numero")];
const CAMARA = [attr("aro", "numero"), attr("aplicacao", "lista", { opcoes: ["Carro", "Moto"] })];
const BATERIA = [attr("amperagem", "numero", { sufixo: " A", obrigatorio: true }), attr("marca", "texto"), attr("antigo", "texto", { ativo: false })];
const bateria: Categoria = { id: "b", nome: "Bateria", grupo: null, ordem: 1, ativa: true, totalProdutos: 1, atributos: BATERIA };

const dados: ProdutoInput = {
  codigo: null, nome: "Bateria Moura 60A", categoria: "Bateria", atributos: { amperagem: 60, marca: "Moura" }, atributosNa: [], veiculo: null, unidade: "un",
  fornecedorId: null, custo: 300, precoTabela: 450, estoqueMinimo: 1,
};
const produto: Produto = {
  ...dados, id: "p", categoriaId: "b", atributos: { amperagem: 60, marca: "Moura", antigo: "x" }, atributosNa: [], medida: null, ativo: true, saldo: 2, margem: 0.33, pendencias: [],
};

describe("montarAtributos", () => {
  it("(a) manda todos os visíveis, mesmo quando só um mudou", () => {
    const campos = { ...camposDaCategoria(BATERIA, produto.atributos), marca: "Heliar" };
    expect(montarAtributos(BATERIA, campos)).toEqual({ amperagem: 60, marca: "Heliar" });
  });
  it("(b) nunca manda chave oculta nem da categoria anterior", () => {
    expect(montarAtributos(BATERIA, { amperagem: "60", antigo: "x", aro: "13" })).toEqual({ amperagem: 60 });
  });
  it("(c) número vai como number (vírgula aceita) e vazio é omitido", () => {
    expect(montarAtributos(PNEU, { aro: "13", largura: " 7,5 ", perfil: "  " })).toEqual({ aro: 13, largura: 7.5 });
  });
  it("número inválido não some: segue para a validação acusar", () => {
    const atributos = montarAtributos(BATERIA, { amperagem: "60A" });
    expect(errosDosAtributos(bateria, atributos, true)).toEqual({ amperagem: "amperagem deve ser um número" });
  });
});

it("trocar de categoria mantém o que é comum e descarta o resto", () => {
  expect(camposDaCategoria(CAMARA, { aro: "13", largura: "175", aplicacao: "Barco" })).toEqual({ aro: "13", aplicacao: "" });
  expect(camposDaCategoria([attr("marca", "numero")], { marca: "Moura" })).toEqual({ marca: "" });
});

it("obrigatório só é cobrado quando os atributos vão no pedido", () => {
  expect(errosDosAtributos(bateria, {}, false)).toEqual({});
  expect(Object.keys(errosDosAtributos(bateria, {}, true))).toEqual(["amperagem"]);
});

describe("montarPatch", () => {
  it("mudar só o preço não manda atributos", () => {
    const mudaram = mudouAtributos(produto, dados, dados.atributos as Record<string, string | number>, BATERIA);
    expect(mudaram).toBe(false);
    expect(montarPatch(produto, { ...dados, precoTabela: 500 }, mudaram, "reajuste")).toEqual({ precoTabela: 500, motivo: "reajuste" });
  });
  it("trocar a categoria sempre manda os atributos, mesmo vazios", () => {
    const novo = { ...dados, categoria: "Outros", atributos: {} };
    const mudaram = mudouAtributos(produto, novo, {}, []);
    expect(montarPatch(produto, novo, mudaram, "categoria errada")).toEqual({ categoria: "Outros", atributos: {}, atributosNa: [], motivo: "categoria errada" });
  });
  it("apagar um valor conta como mudança; nada mudado devolve null", () => {
    expect(mudouAtributos(produto, dados, { amperagem: 60 }, BATERIA)).toBe(true);
    expect(montarPatch(produto, dados, false, "nada")).toBeNull();
  });
});

describe("não se aplica", () => {
  it("o dispensado não manda valor, não é cobrado e conta como mudança", () => {
    const campos = { amperagem: "60", marca: "Moura" };
    const atributos = montarAtributos(BATERIA, campos, ["amperagem"]);
    expect(atributos).toEqual({ marca: "Moura" });
    expect(errosDosAtributos(bateria, atributos, true, ["amperagem"])).toEqual({});
    const novo = { ...dados, atributos, atributosNa: ["amperagem"] };
    expect(mudouAtributos({ ...produto, atributos }, novo, atributos, BATERIA)).toBe(true);
    expect(montarPatch(produto, novo, true, "não tem")).toEqual({ atributos, atributosNa: ["amperagem"], motivo: "não tem" });
  });
  it("trocar de categoria só guarda a marca que a nova também tem", () => {
    expect(marcasDaCategoria(CAMARA, ["perfil", "aro"])).toEqual(["aro"]);
    expect(marcasDaCategoria(BATERIA, ["antigo"])).toEqual([]);
  });
});

it("atributosParaExibir usa unidade e vírgula, sem ocultos nem vazios", () => {
  expect(atributosParaExibir(BATERIA, { amperagem: 60.5, antigo: "x" })).toEqual([{ chave: "amperagem", rotulo: "amperagem", texto: "60,5 A" }]);
});
