import { describe, expect, it } from "vitest";
import type { Categoria, CategoriaAtributo } from "@borracharia/shared";
import { atributosDoNome, extrairAtributos, extrairMedida } from "./extrair-atributos.js";

describe("extrairMedida", () => {
  it.each([
    ["Pneu 1757013", { largura: 175, perfil: 70, aro: 13 }],
    ["Pneu 175/70 R13", { largura: 175, perfil: 70, aro: 13 }],
    ["Pneu 185R14", { largura: 185, perfil: null, aro: 14 }],
    ["Pneu 20570r15", { largura: 205, perfil: 70, aro: 15 }],
    ["Pneu 205/70 R15 (2057015)", { largura: 205, perfil: 70, aro: 15 }],
    ["Pneu 90/90-18", { largura: 90, perfil: 90, aro: 18 }],
    ["Pneu 295/80 R22.5", { largura: 295, perfil: 80, aro: 22.5 }],
    ["Aro 15 liga", null],
    // Medida em polegadas não cabe em largura (mm) e perfil (%).
    ["Pneu 5.60-15", null],
    ["Pneu 10.00R20", null],
    ["Pneu 31x10.50R15", null],
    // Duas medidas, inteiras ou pela metade: não escolhe nenhuma.
    ["Pneu 175/70 R13 e 175/70 R14", null],
    ["Pneu 1757013 / 1857014", null],
    ["Pneu 205/45 e 205/40 R17", null],
    ["Pneu 175/70 R13/14", null],
    ["Pneu 175/70 R13 ou 185 R14", null],
    // Código de 7 dígitos não é medida, nem sozinho nem ao lado de uma.
    ["Pneu 1234567", null],
    ["Pneu 175/70 R13 cód 1234567", { largura: 175, perfil: 70, aro: 13 }],
  ])("%s", (nome, esperado) => expect(extrairMedida(nome)).toEqual(esperado));
});

describe("extrairAtributos", () => {
  it("pneu: largura, perfil e aro", () => {
    expect(extrairAtributos("Pneu", "Pneu 1757013")).toEqual({ largura: 175, perfil: 70, aro: 13 });
    expect(extrairAtributos("Pneu remold", "Pneu remold 185R14")).toEqual({ largura: 185, aro: 14 });
  });
  it("pneu sem medida fica sem atributos", () => {
    expect(extrairAtributos("Pneu", "Pneu Aro 15 liga")).toEqual({});
  });
  it("bateria: amperagem e marca", () => {
    expect(extrairAtributos("Bateria", "Bateria Moura 60A")).toEqual({ amperagem: 60, marca: "Moura" });
    expect(extrairAtributos("Bateria", "Bateria Heliar 45Ah")).toEqual({ amperagem: 45, marca: "Heliar" });
  });
  it("bateria: só marca conhecida, e nada quando há duas", () => {
    expect(extrairAtributos("Bateria", "BATERIA SELADA 60AH MOURA")).toEqual({ amperagem: 60, marca: "Moura" });
    expect(extrairAtributos("Bateria", "Bateria selada 60A")).toEqual({ amperagem: 60 });
    expect(extrairAtributos("Bateria", "Bateria Moura ou Heliar 60A/70A")).toEqual({});
  });
  it("óleo: viscosidade normalizada", () => {
    expect(extrairAtributos("Óleo", "Óleo 5W30 Sentético")).toEqual({ viscosidade: "5W-30" });
    expect(extrairAtributos("Óleo", "Óleo 10w-40")).toEqual({ viscosidade: "10W-40" });
    expect(extrairAtributos("Óleo", "Óleo W80")).toEqual({ viscosidade: "80W" });
    expect(extrairAtributos("Óleo", "Óleo 80w")).toEqual({ viscosidade: "80W" });
    expect(extrairAtributos("Óleo", "Óleo 85W140")).toEqual({ viscosidade: "85W-140" });
    expect(extrairAtributos("Óleo", "Óleo W40")).toEqual({});
    expect(extrairAtributos("Óleo", "Óleo 5W30 ou 10W40")).toEqual({});
    expect(extrairAtributos("Óleo", "Óleo de freio")).toEqual({});
  });
  it.each([
    ["Óleo motor 5W30 sintético Lubrax 1L", { viscosidade: "5W-30", uso: "Motor", tipo: "Sintético", marca: "Lubrax", volume: 1 }],
    ["OLEO MOTOR DIESEL 15W40 MINERAL SHELL 20 LITROS", { viscosidade: "15W-40", uso: "Motor diesel", tipo: "Mineral", marca: "Shell", volume: 20 }],
    ["Óleo semi-sintético 10W40 500ml", { viscosidade: "10W-40", tipo: "Semissintético", volume: 0.5 }],
    ["Óleo semissintético 10W40", { viscosidade: "10W-40", tipo: "Semissintético" }],
    ["Óleo transmissão automática", { uso: "Câmbio automático" }],
    ["Óleo direção hidráulica", { uso: "Direção hidráulica" }],
    ["Óleo de transmissão 80W", { viscosidade: "80W", uso: "Transmissão" }],
    // Sem clareza, fica vazio: propaganda, combustível duplo, dois usos, cilindrada, embalagem, marca desconhecida.
    ["Óleo 5W30 tecnologia sintética", { viscosidade: "5W-30" }],
    ["Óleo motor diesel e gasolina", {}],
    ["Óleo câmbio e direção", { uso: "Direção hidráulica" }],
    ["Óleo transmissão e direção", {}],
    ["Óleo 5W30 motor 1.6L", { viscosidade: "5W-30", uso: "Motor" }],
    ["Óleo 5W30 caixa 12", { viscosidade: "5W-30" }],
    ["Óleo mineral ou sintético Marca Nova", {}],
    ["Óleo 1L e 500ml", {}],
  ])("óleo: %s", (nome, esperado) => expect(extrairAtributos("Óleo", nome)).toEqual(esperado));
  it("câmara de ar: aro e aplicação, esta só quando escrita", () => {
    expect(extrairAtributos("Câmara de ar", "Câmara de ar 15")).toEqual({ aro: 15 });
    expect(extrairAtributos("Câmara de ar", "CAMARA DE AR ARO 13 CARRO")).toEqual({ aro: 13, aplicacao: "Carro" });
    expect(extrairAtributos("Câmara de ar", "Câmara de ar carro/moto")).toEqual({});
    for (const n of ["Câmara de ar 13/14", "Câmara de ar 90/90-18", "Câmara de ar aro 13 ou 14"]) expect(extrairAtributos("Câmara de ar", n), n).toEqual({});
    expect(extrairAtributos("Câmara de ar", "Câmara de ar 17 moto")).toEqual({ aro: 17, aplicacao: "Moto" });
  });
  it("roda: aro", () => {
    expect(extrairAtributos("Roda", "Aro 14 liga (conjunto)")).toEqual({ aro: 14 });
    expect(extrairAtributos("Roda", "Aro 14/15 liga")).toEqual({});
  });
  it("categoria sem regra (Outros ou criada depois) não tem atributos", () => {
    expect(extrairAtributos("Outros", "Pneu 1757013")).toEqual({});
    expect(extrairAtributos("Acessório", "Cola 60A")).toEqual({});
  });
  it("não diferencia caixa e acento no nome da categoria", () => {
    expect(extrairAtributos("OLEO", "Óleo 5W30")).toEqual({ viscosidade: "5W-30" });
  });
});

describe("atributosDoNome", () => {
  const def = (chave: string, tipo: CategoriaAtributo["tipo"], extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo =>
    ({ id: chave, chave, rotulo: chave, tipo, opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true, ...extra });
  const oleo = (atributos: CategoriaAtributo[]): Pick<Categoria, "nome" | "atributos"> => ({ nome: "Óleo", atributos });
  const NOME = "Óleo motor 5W30 sintético Shell 1L";
  it("só grava o que a categoria tem, visível, do mesmo tipo e com a opção na lista", () => {
    expect(atributosDoNome(oleo([def("viscosidade", "texto")]), NOME)).toEqual({ viscosidade: "5W-30" });
    expect(atributosDoNome(oleo([
      def("viscosidade", "numero"), def("marca", "texto", { ativo: false }), def("uso", "lista", { opcoes: ["Motor"] }), def("tipo", "lista", { opcoes: ["Mineral"] }),
    ]), NOME)).toEqual({ uso: "Motor" });
  });
  it("volume só entra em coluna de litros", () => {
    expect(atributosDoNome(oleo([def("volume", "numero", { sufixo: " L" })]), NOME)).toEqual({ volume: 1 });
    expect(atributosDoNome(oleo([def("volume", "numero", { sufixo: " ml" })]), NOME)).toEqual({});
  });
});
