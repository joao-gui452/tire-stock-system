import { describe, expect, it } from "vitest";
import { extrairAtributos, extrairMedida, formatarMedida } from "./extrair-atributos.js";

describe("extrairMedida", () => {
  it.each([
    ["Pneu 1757013", { largura: 175, perfil: 70, aro: 13 }],
    ["Pneu 175/70 R13", { largura: 175, perfil: 70, aro: 13 }],
    ["Pneu 185R14", { largura: 185, perfil: null, aro: 14 }],
    ["Aro 15 liga", null],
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
  it("óleo: viscosidade normalizada", () => {
    expect(extrairAtributos("Óleo", "Óleo 5W30 Sentético")).toEqual({ viscosidade: "5W-30" });
    expect(extrairAtributos("Óleo", "Óleo 10w-40")).toEqual({ viscosidade: "10W-40" });
    expect(extrairAtributos("Óleo", "Óleo W80")).toEqual({ viscosidade: "W80" });
    expect(extrairAtributos("Óleo", "Óleo de freio")).toEqual({});
  });
  it("câmara de ar: aro e aplicação", () => {
    expect(extrairAtributos("Câmara de ar", "Câmara de ar 15")).toEqual({ aro: 15, aplicacao: "Carro" });
    expect(extrairAtributos("Câmara de ar", "Câmara de ar 17 moto")).toEqual({ aro: 17, aplicacao: "Moto" });
  });
  it("roda: aro", () => {
    expect(extrairAtributos("Roda", "Aro 14 liga (conjunto)")).toEqual({ aro: 14 });
  });
  it("categoria sem regra (Outros ou criada depois) não tem atributos", () => {
    expect(extrairAtributos("Outros", "Pneu 1757013")).toEqual({});
    expect(extrairAtributos("Acessório", "Cola 60A")).toEqual({});
  });
  it("não diferencia caixa e acento no nome da categoria", () => {
    expect(extrairAtributos("OLEO", "Óleo 5W30")).toEqual({ viscosidade: "5W-30" });
  });
});

describe("formatarMedida", () => {
  it("com e sem perfil", () => {
    expect(formatarMedida({ largura: 175, perfil: 70, aro: 13 })).toBe("175/70 R13");
    expect(formatarMedida({ largura: 185, aro: 14 })).toBe("185 R14");
    expect(formatarMedida({ aro: 14 })).toBeNull();
  });
});
