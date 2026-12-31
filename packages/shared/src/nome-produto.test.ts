import { describe, expect, it } from "vitest";
import { formatarMedida, mesmoNomeDeProduto, sugerirNome } from "./nome-produto.js";
import type { AtributosProduto } from "./schemas.js";

const nome = (categoria: string, atributos: AtributosProduto) => sugerirNome({ categoria, atributos });
const def = (chave: string, sufixo: string | null = null, ativo = true) => ({ chave, sufixo, ativo });

describe("sugerirNome", () => {
  it.each<[string, AtributosProduto, string | null]>([
    ["Pneu", { largura: 175, perfil: 70, aro: 13, marca: "Pirelli", modelo_ou_linha: "P400" }, "Pneu 175/70 R13 Pirelli P400"],
    ["Pneu", { largura: 185, aro: 14 }, "Pneu 185 R14"],
    ["Pneu remold", { largura: 175, perfil: 70, aro: 13, marca: "Marca", modelo_ou_linha: "Linha" }, "Pneu 175/70 R13 Marca Linha Remold"],
    ["Pneu", { aro: 13, marca: "Pirelli" }, null],
    ["Câmara de ar", { aro: 18, aplicacao: "Moto", modelo_ou_medida: "MG-18" }, "Câmara de ar aro 18 moto MG-18"],
    ["Câmara de ar", { aro: 13, serve_ate_o_aro: 14, aplicacao: "Carro" }, "Câmara de ar aro 13/14 carro"],
    ["Bateria", { amperagem: 60, marca: "Moura", polo_positivo: "Direito" }, "Bateria Moura 60A polo direito"],
    ["Óleo", { uso: "Motor", viscosidade: "5W-30", tipo: "Sintético", marca: "Lubrax", volume: 1 }, "Óleo motor 5W-30 sintético Lubrax 1 L"],
    ["oleo", { uso: "Direção hidráulica", volume: 0.5 }, "Óleo hidráulico 0,5 L"],
    ["Óleo", { uso: "Direção hidráulica", marca: "Marca", volume: 1 }, "Óleo hidráulico Marca 1 L"],
    ["Óleo", { marca: "Lubrax" }, null],
    ["Filtro", { tipo: "Óleo", formato: "Blindado", serve_em: "Carro" }, "Filtro de óleo blindado Carro"],
    ["Fluidos e sprays", { tipo: "Fluido de freio", especificacao: "DOT 4" }, "Fluido de freio DOT 4"],
    ["Fluidos e sprays", { tipo: "Radiador", marca: "Marca", volume: 500 }, "Fluido de radiador Marca 500 ml"],
    ["Roda", { aro: 14, material: "Liga leve", furacao: "4x100" }, "Roda aro 14 liga leve 4x100"],
    ["Outros", {}, null],
    ["Bateria", { amperagem: null, marca: "  " }, null],
  ])("%s %j", (categoria, atributos, esperado) => expect(nome(categoria, atributos)).toBe(esperado));

  it("filtro termina com marca e código; as outras categorias não levam o código", () => {
    const filtro = { categoria: "Filtro", atributos: { tipo: "Ar", marca: "Marca" } };
    expect(sugerirNome({ ...filtro, codigo: " ABC123 " })).toBe("Filtro de ar Marca ABC123");
    expect(sugerirNome({ ...filtro, codigo: null })).toBe("Filtro de ar Marca");
    expect(sugerirNome({ categoria: "Filtro", atributos: { marca: "Marca" }, codigo: "ABC123" })).toBeNull();
    expect(sugerirNome({ categoria: "Bateria", atributos: { amperagem: 60 }, codigo: "ABC123" })).toBe("Bateria 60A");
  });
  it("usa a unidade da característica quando ela tem uma", () => {
    expect(sugerirNome({ categoria: "Óleo", atributos: { viscosidade: "5W-30", volume: 500 }, definicoes: [def("volume", " ml")] })).toBe("Óleo 5W-30 500 ml");
  });
  it("categoria criada pela loja: nome dela e as características visíveis, na ordem", () => {
    const definicoes = [def("peso", " g"), def("antigo", null, false), def("cor")];
    expect(sugerirNome({ categoria: "Contrapeso", atributos: { cor: "Cinza", antigo: "x", peso: 7.5 }, definicoes })).toBe("Contrapeso 7,5 g Cinza");
    expect(sugerirNome({ categoria: "Contrapeso", atributos: {}, definicoes })).toBeNull();
  });
  it("não corta nome comprido demais: não sugere", () => {
    expect(nome("Filtro", { tipo: "Ar", serve_em: "x".repeat(80), marca: "y".repeat(80) })).toBeNull();
  });
});

it("formatarMedida: com e sem perfil", () => {
  expect(formatarMedida({ largura: 175, perfil: 70, aro: 13 })).toBe("175/70 R13");
  expect(formatarMedida({ largura: 185, aro: 14 })).toBe("185 R14");
  expect(formatarMedida({ aro: 14 })).toBeNull();
});

it("mesmoNomeDeProduto segue o índice do banco: ignora caixa e pontas, não o acento", () => {
  expect(mesmoNomeDeProduto(" ÓLEO 5W-30", "óleo 5W-30 ")).toBe(true);
  expect(mesmoNomeDeProduto("Oleo", "Óleo")).toBe(false);
});
