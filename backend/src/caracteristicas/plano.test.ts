import { describe, expect, it } from "vitest";
import type { Produto } from "@borracharia/shared";
import { lerPlano, type ItemPlano } from "./plano.js";
import { camposInversos, conferirItens, ordenarPorUnicos } from "./regras.js";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const erros = (plano: unknown) => lerPlano(JSON.stringify(plano)).erros;
const levaA = (campos: unknown, extra: object = {}) => ({ versao: 1, levaA: { motivo: "Teste", itens: [{ id: ID(1), produto: "Filtro X", campos }] }, ...extra });

describe("lerPlano", () => {
  it("aceita o plano completo, inclusive anotações que o comando não usa", () => {
    expect(erros({
      ...levaA({ categoria: { de: "Óleo", para: "Filtro" }, codigo: { de: null, para: "ABC" }, atributos: { tipo: { de: null, para: "Ar" } }, atributos_na: { de: [], para: ["perfil"] } }),
      geradoEm: "2026-01-01", leiame: "x", levaC: { aplicar: false, itens: [{ id: ID(2), produto: "Y", camposFora: ["nome"], pergunta: "p1", motivo: "m" }] },
      categorias: { novas: [{ nome: "Filtro", grupo: null, atributos: [{ chave: "tipo", rotulo: "Tipo", tipo: "lista", opcoes: ["Ar"], sufixo: null, obrigatorio: false, cobrar: true }] }], ajustes: [] },
    })).toEqual([]);
  });
  it.each<[string, unknown, string]>([
    ["falta o para", levaA({ codigo: { de: null } }), 'Leva A, item 1, produto "Filtro X", campo codigo.para: não foi informado'],
    ["falta o de", levaA({ atributos: { marca: { para: "Z" } } }), 'Leva A, item 1, produto "Filtro X", campo atributos.marca.de: deve ser texto, número ou null'],
    ["campo que não existe", levaA({ codgo: { de: null, para: "A" } }), 'Leva A, item 1, produto "Filtro X": não é aceito aqui: codgo'],
    ["nome fora da leva B", levaA({ nome: { de: "A", para: "BB" } }), 'Leva A, item 1, produto "Filtro X": não é aceito aqui: nome'],
    ["código comprido", levaA({ codigo: { de: null, para: "x".repeat(31) } }), 'Leva A, item 1, produto "Filtro X", campo codigo.para: passa do máximo (30)'],
    ["valor de tipo errado", levaA({ atributos: { aro: { de: null, para: [13] } } }), 'Leva A, item 1, produto "Filtro X", campo atributos.aro.para: deve ser texto, número ou null'],
    ["leva C marcada para aplicar", { versao: 1, levaC: { aplicar: true, itens: [] } }, "levaC.aplicar: deve ser false"],
    ["campo que está na leva C", levaA({ atributos: { tipo: { de: null, para: "Ar" } } }, { levaC: { aplicar: false, itens: [{ id: ID(1), camposFora: ["atributos.tipo"] }] } }),
      'Leva A, item 1, produto "Filtro X", campo atributos.tipo: este campo está na leva C, que espera confirmação e nunca é aplicada'],
  ])("%s", (_nome, plano, esperado) => expect(erros(plano)[0]).toBe(esperado));
  it("produto repetido e JSON quebrado", () => {
    const item = { id: ID(1), produto: "A", campos: { nome: { de: "A", para: "BB" } } };
    expect(erros({ versao: 1, levaB: { motivo: "Teste", itens: [item, item] } })).toEqual(['Leva B, item 2, produto "A", campo id: o mesmo produto aparece duas vezes nesta leva']);
    expect(lerPlano("{").erros[0]).toMatch(/^O arquivo não é um JSON válido/);
  });
});

const prod = (n: number, nome: string, extra: Partial<Produto> = {}): Produto => ({
  id: ID(n), nome, codigo: null, categoria: "Pneu", categoriaId: "c", atributos: {}, atributosNa: [], medida: null, veiculo: null, unidade: "un", fornecedorId: null,
  custo: null, precoTabela: null, estoqueMinimo: 0, ativo: true, saldo: 0, margem: null, pendencias: [], ...extra,
});
const mapa = (...ps: Produto[]) => new Map(ps.map((p) => [p.id, p]));
const renomear = (n: number, de: string, para: string): ItemPlano => ({ id: ID(n), produto: de, campos: { nome: { de, para } } });

describe("conferirItens", () => {
  const item: ItemPlano = { id: ID(1), produto: "P", campos: { codigo: { de: null, para: "X" }, atributos: { aro: { de: null, para: 13 } } } };
  it("por fazer, já feito, e mistura vira conflito", () => {
    expect(conferirItens([item], mapa(prod(1, "P")))).toEqual({ pendentes: [item], conflitos: [] });
    expect(conferirItens([item], mapa(prod(1, "P", { codigo: "X", atributos: { aro: 13 } })))).toEqual({ pendentes: [], conflitos: [] });
    expect(conferirItens([item], mapa(prod(1, "P", { codigo: "X" }))).conflitos).toEqual(['"P", codigo: já está com o valor novo ("X"), mas o resto do plano não foi aplicado']);
    expect(conferirItens([item], mapa(prod(1, "P", { atributos: { aro: 14 } }))).conflitos).toEqual(['"P", atributos.aro: o plano esperava vazio, mas está "14"']);
  });
  it("produto que sumiu, desativado ou com a característica dispensada", () => {
    expect(conferirItens([item], mapa()).conflitos[0]).toContain("não existe mais");
    expect(conferirItens([item], mapa(prod(1, "P", { ativo: false }))).conflitos[0]).toContain("está desativado");
    expect(conferirItens([item], mapa(prod(1, "P", { atributosNa: ["aro"] }))).conflitos[0]).toContain('marcado como "não se aplica"');
  });
});

describe("ordenarPorUnicos", () => {
  const nomes = (itens: ItemPlano[], ...ps: Produto[]) => { const r = ordenarPorUnicos(itens, mapa(...ps)); return [r.ordem.map((i) => i.produto), r.conflitos]; };
  it("quem larga o nome é gravado antes de quem o recebe", () => {
    expect(nomes([renomear(1, "A", "B"), renomear(2, "B", "C")], prod(1, "A"), prod(2, "B"))).toEqual([["B", "A"], []]);
  });
  it("nome de outro produto, mesmo desativado, repetido no plano ou em círculo", () => {
    expect(nomes([renomear(1, "A", "b ")], prod(1, "A"), prod(2, "B", { ativo: false }))[1]).toEqual(['"A", nome: "b " já é de outro produto (desativado): "B"']);
    expect(nomes([renomear(1, "A", "Z"), renomear(2, "B", "z")], prod(1, "A"), prod(2, "B"))[1]).toEqual(['"B", nome: "z" também vai para "A"']);
    expect(nomes([renomear(1, "A", "B"), renomear(2, "B", "A")], prod(1, "A"), prod(2, "B"))[1]).toHaveLength(1);
  });
  it("mudar só a caixa do próprio nome é permitido", () => {
    expect(nomes([renomear(1, "pneu", "Pneu")], prod(1, "pneu"))).toEqual([["pneu"], []]);
  });
});

it("camposInversos traz só o que mudou, com antes e depois trocados", () => {
  const antes = prod(1, "A", { atributos: { aro: 13, marca: "Z" }, atributosNa: ["perfil"] });
  expect(camposInversos(antes, { ...antes, codigo: "X", categoria: "Roda", atributos: { aro: 13, tipo: "T" }, atributosNa: [] })).toEqual({
    categoria: { de: "Roda", para: "Pneu" }, codigo: { de: "X", para: null },
    atributos: { marca: { de: null, para: "Z" }, tipo: { de: "T", para: null } }, atributos_na: { de: [], para: ["perfil"] },
  });
  expect(camposInversos(antes, antes)).toEqual({});
});
