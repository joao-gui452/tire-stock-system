import { describe, expect, it } from "vitest";
import type { LinhaInterpretada } from "@borracharia/shared";
import { daPrevia, juntarPorProduto, pendencias, podeConfirmar, repetidos, totais } from "./compra-linhas";

const cand = (id: string, nome: string) => ({ produtoId: id, nome, score: 0.9, saldo: 3, custo: 10 });
const ID1 = "00000000-0000-4000-8000-000000000001";
const ID2 = "00000000-0000-4000-8000-000000000002";

function linha(p: Partial<LinhaInterpretada>): LinhaInterpretada {
  return { linha: 1, textoOriginal: "x", termo: "x", quantidade: 1, quantidadeAssumida: false, custoUnitario: null, status: "RESOLVIDA", melhor: cand(ID1, "A"), alternativas: [], ...p };
}

describe("daPrevia / pendencias", () => {
  it("resolvida já vem conferida; ambígua não; não encontrada fica sem produto", () => {
    const ls = daPrevia([
      linha({}),
      linha({ linha: 2, status: "AMBIGUA", melhor: cand(ID2, "B") }),
      linha({ linha: 3, status: "NAO_ENCONTRADA", melhor: null }),
    ]);
    expect(ls.map((l) => l.conferida)).toEqual([true, false, false]);
    expect(pendencias(ls)).toEqual({ semProduto: 1, naoConferidas: 1, quantidadeInvalida: 0 });
    expect(podeConfirmar(ls)).toBe(false);
  });
  it("libera quando tudo está resolvido", () => expect(podeConfirmar(daPrevia([linha({})]))).toBe(true));
  it("lista vazia não confirma", () => expect(podeConfirmar([])).toBe(false));
  it("quantidade inválida bloqueia", () => {
    const ls = daPrevia([linha({})]);
    ls[0]!.quantidade = 0;
    expect(podeConfirmar(ls)).toBe(false);
  });
});

describe("juntarPorProduto / totais", () => {
  it("soma linhas do mesmo produto e usa o último custo informado", () => {
    const ls = daPrevia([linha({ quantidade: 2, custoUnitario: 5 }), linha({ linha: 2, quantidade: 3 }), linha({ linha: 3, melhor: cand(ID2, "B"), quantidade: 1 })]);
    expect(repetidos(ls)).toBe(1);
    const itens = juntarPorProduto(ls, true);
    expect(itens).toEqual([
      { produtoId: ID1, quantidade: 5, custoUnitario: 5 },
      { produtoId: ID2, quantidade: 1, custoUnitario: null },
    ]);
    expect(totais(itens)).toEqual({ produtos: 2, unidades: 6, valor: 25 });
  });
  it("funcionário nunca envia custo", () => {
    const itens = juntarPorProduto(daPrevia([linha({ custoUnitario: 9 })]), false);
    expect(itens[0]?.custoUnitario).toBeNull();
  });
});
