import { describe, expect, it } from "vitest";
import {
  categoriaParaGravar,
  chaveNome,
  inferirCategoria,
  limparPreco,
  limparQuantidade,
  normalizarEntradaSaida,
  normalizarVeiculo,
  serialParaDataLocal,
} from "./normalizar.js";

describe("chaveNome", () => {
  it("ignora acento, caixa e espaços repetidos", () => {
    expect(chaveNome("  Câmara  de AR 14 ")).toBe("camara de ar 14");
  });
});

describe("limparPreco", () => {
  it("aceita número e texto numérico", () => {
    expect(limparPreco(250)).toEqual({ valor: 250, descarte: null });
    expect(limparPreco("219,61")).toEqual({ valor: 219.61, descarte: null });
  });
  it("descarta placeholders, erros do Excel, zero, negativo e vazio", () => {
    expect(limparPreco("x").descarte).toBe("placeholder");
    expect(limparPreco("#VALUE!").descarte).toBe("placeholder");
    expect(limparPreco("#N/A").descarte).toBe("placeholder");
    expect(limparPreco(0).descarte).toBe("zero");
    expect(limparPreco(-5).descarte).toBe("negativo");
    expect(limparPreco(null).descarte).toBe("vazio");
  });
  it("arredonda para centavos", () => {
    expect(limparPreco(60.389999999999986).valor).toBe(60.39);
  });
});

describe("limparQuantidade", () => {
  it("só aceita inteiro positivo", () => {
    expect(limparQuantidade(3)).toBe(3);
    expect(limparQuantidade("4")).toBe(4);
    expect(limparQuantidade(0)).toBeNull();
    expect(limparQuantidade(1.5)).toBeNull();
    expect(limparQuantidade("#N/A")).toBeNull();
    expect(limparQuantidade(null)).toBeNull();
  });
});

describe("normalizarVeiculo", () => {
  it("normaliza 'carro ' e rejeita desconhecidos", () => {
    expect(normalizarVeiculo("carro ")).toBe("Carro");
    expect(normalizarVeiculo("Moto")).toBe("Moto");
    expect(normalizarVeiculo("0")).toBeNull();
    expect(normalizarVeiculo(null)).toBeNull();
  });
});

describe("normalizarEntradaSaida", () => {
  it("reconhece Saída com acento", () => {
    expect(normalizarEntradaSaida("Saída")).toBe("SAIDA");
    expect(normalizarEntradaSaida("entrada")).toBe("ENTRADA");
    expect(normalizarEntradaSaida("x")).toBeNull();
  });
});

describe("inferirCategoria", () => {
  it.each([
    ["Pneu 1757013 (Remold)", "Pneu remold"],
    ["Pneu 1757013", "Pneu"],
    ["1757013 (titanio)", "Pneu"],
    ["Pneu de fusca", "Pneu"],
    ["Câmara de ar 14", "Câmara de ar"],
    ["Bateria Moura 60A", "Bateria"],
    ["Aro 13 liga (conjunto)", "Roda"],
    ["15w40 lubrax", "Óleo"],
    ["Caixa de óleo 20W50 (Caixa 12)", "Óleo"],
    ["Silicone Spray", "Fluidos e sprays"],
    ["Filtro de óleo carro", "Filtro"],
    ["Óleo de freio DOT 4", "Fluidos e sprays"],
    ["Fluido de freio hidráulico DOT 3", "Fluidos e sprays"],
    ["Aditivo para radiador", "Fluidos e sprays"],
    ["Fluido de direção hidráulica", "Óleo"],
    ["Óleo hidráulico", "Óleo"],
    ["Pastilha de freio", "Outros"],
  ])("%s → %s", (nome, categoria) => {
    expect(inferirCategoria(nome)).toBe(categoria);
  });
});

describe("categoriaParaGravar", () => {
  const cat = (nome: string, ativa = true) => ({ id: nome, nome, grupo: null, ordem: 1, ativa, totalProdutos: 0, atributos: [] });
  it("Filtro e Fluidos viram Outros se a loja não tem a categoria; as outras não são trocadas em silêncio", () => {
    expect(categoriaParaGravar("Filtro", [cat("Outros"), cat("filtro")])?.nome).toBe("filtro");
    expect(categoriaParaGravar("Filtro", [cat("Outros"), cat("Filtro", false)])?.nome).toBe("Outros");
    expect(categoriaParaGravar("Fluidos e sprays", [cat("Outros")])?.nome).toBe("Outros");
    expect(categoriaParaGravar("Pneu", [cat("Outros")])).toBeUndefined();
  });
});

describe("serialParaDataLocal", () => {
  it("converte serial do Excel em relógio de parede", () => {
    expect(serialParaDataLocal(46369.5)).toBe("2026-12-13T12:00:00");
  });
  it("rejeita valores fora do intervalo ou não numéricos", () => {
    expect(serialParaDataLocal(12)).toBeNull();
    expect(serialParaDataLocal("#N/A")).toBeNull();
    expect(serialParaDataLocal(null)).toBeNull();
  });
});
