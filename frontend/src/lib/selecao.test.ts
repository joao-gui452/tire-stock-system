import { describe, expect, it } from "vitest";
import { acharPorDigitacao, filtrarOpcoes, moverNaLista, opcoesDeTexto, precisaDeBusca } from "./selecao";

const opcoes = [{ valor: "", rotulo: "Não informado" }, ...opcoesDeTexto(["Câmara", "Carro", "Óleo", "Pneu"])];

describe("filtrarOpcoes", () => {
  it("ignora acento, caixa e espaços em volta", () => {
    expect(filtrarOpcoes(opcoes, " OLEO ").map((o) => o.rotulo)).toEqual(["Óleo"]);
    expect(filtrarOpcoes(opcoes, "ca").map((o) => o.rotulo)).toEqual(["Câmara", "Carro"]);
  });
  it("sem busca mostra tudo; com busca esconde a opção vazia", () => {
    expect(filtrarOpcoes(opcoes, "  ")).toEqual(opcoes);
    expect(filtrarOpcoes(opcoes, "informado")).toEqual([]);
  });
});

describe("moverNaLista", () => {
  it("anda e para nas pontas", () => {
    expect(moverNaLista(0, "ArrowDown", 3)).toBe(1);
    expect(moverNaLista(2, "ArrowDown", 3)).toBe(2);
    expect(moverNaLista(0, "ArrowUp", 3)).toBe(0);
    expect(moverNaLista(1, "Home", 3)).toBe(0);
    expect(moverNaLista(1, "End", 3)).toBe(2);
  });
  it("sem opção em foco começa por uma das pontas", () => {
    expect(moverNaLista(-1, "ArrowDown", 3)).toBe(0);
    expect(moverNaLista(-1, "ArrowUp", 3)).toBe(2);
  });
  it("ignora outras teclas e lista vazia", () => {
    expect(moverNaLista(0, "a", 3)).toBeNull();
    expect(moverNaLista(-1, "ArrowDown", 0)).toBeNull();
  });
});

describe("acharPorDigitacao", () => {
  it("acha pelo começo, sem acento", () => {
    expect(acharPorDigitacao(opcoes, "ol", 0)).toBe(3);
    expect(acharPorDigitacao(opcoes, "car", 1)).toBe(2);
    expect(acharPorDigitacao(opcoes, "x", 0)).toBe(-1);
    expect(acharPorDigitacao(opcoes, "", 0)).toBe(-1);
  });
  it("a mesma letra repetida dá a volta entre as opções", () => {
    expect(acharPorDigitacao(opcoes, "c", 0)).toBe(1);
    expect(acharPorDigitacao(opcoes, "cc", 1)).toBe(2);
    expect(acharPorDigitacao(opcoes, "ccc", 2)).toBe(1);
  });
});

it("a busca só aparece em lista comprida", () => {
  expect(precisaDeBusca(8)).toBe(false);
  expect(precisaDeBusca(9)).toBe(true);
});
