import { describe, expect, it } from "vitest";
import type { ItemNota } from "@borracharia/shared";
import { decodificarXml, formatarChave, lerFator, oQueFalta, resumirNota, situacaoItem } from "./nota-fiscal";

const item = (extra: Partial<ItemNota>): ItemNota => ({
  nItem: 1, codigoFornecedor: "A", ean: null, descricao: "X", ncm: "4011", cfop: "5102", unidade: "UN", quantidade: 1, valorUnitario: 1, valorProduto: 1,
  valorDesconto: 0, valorFrete: 0, valorIpi: 0, valorSt: 0, destino: "PRODUTO", metodo: "MANUAL", produto: { id: "p", nome: "P", saldo: 0, custo: 10, medida: null },
  produtoNovo: null, motivoIgnorar: null, fator: 1, fatorConferido: true, quantidadeEstoque: 1, custoTotal: 0.1, custoUnitario: 0.1, custoNovo: 11, variacaoCusto: 0.1,
  custoAnterior: null, pendencias: [], avisos: [], ...extra,
});

describe("nota fiscal na tela", () => {
  it("situação de cada item", () => {
    const pendencias = [{ codigo: "CUSTO" as const, mensagem: "" }];
    expect(situacaoItem(item({}))).toBe("CASADO");
    expect(situacaoItem(item({ destino: "NOVO" }))).toBe("NOVO");
    expect(situacaoItem(item({ destino: "NOVO", pendencias }))).toBe("CONFERIR");
    expect(situacaoItem(item({ destino: "PENDENTE", pendencias }))).toBe("SEM_PRODUTO");
    expect(situacaoItem(item({ destino: "IGNORADO" }))).toBe("IGNORADO");
  });
  it("diz o que falta para confirmar", () => {
    const itens = [item({ destino: "PENDENTE" }), item({ destino: "PENDENTE" }), item({ pendencias: [{ codigo: "FATOR", mensagem: "" }] })];
    expect(oQueFalta({ pendencias: ["Diga quem é o fornecedor"], itens }, " a ", 3)).toEqual(["Diga quem é o fornecedor", "2 itens sem produto", "1 item para conferir", "Escreva o motivo"]);
    expect(oQueFalta({ pendencias: [], itens: [item({})] }, "Compra", 3)).toEqual([]);
  });
  it("resumo soma em centavos, ignora os ignorados e não repete produto", () => {
    const r = resumirNota([item({}), item({ custoTotal: 0.2 }), item({ destino: "IGNORADO", custoTotal: 5 }), item({ destino: "NOVO", produto: null, quantidadeEstoque: 4, custoTotal: 0 })]);
    expect(r).toMatchObject({ itens: 3, unidades: 6, custoTotal: 0.3 });
    expect([r.novos.length, r.custosAlterados.length, r.ignorados.length]).toEqual([1, 1, 1]);
  });
  it("lê UTF-8 e Windows-1252", () => {
    const bytes = (s: string): ArrayBuffer => Uint8Array.from(s, (c) => c.charCodeAt(0)).buffer;
    expect(decodificarXml(new TextEncoder().encode("<a>óleo</a>").buffer as ArrayBuffer)).toBe("<a>óleo</a>");
    expect(decodificarXml(bytes('<?xml version="1.0" encoding="ISO-8859-1"?><a>óleo</a>'))).toContain("óleo");
    expect(decodificarXml(bytes("<a>óleo</a>"))).toBe("<a>óleo</a>");
  });
  it("chave em blocos e fator digitado", () => {
    expect(formatarChave("123456789")).toBe("1234 5678 9");
    expect([lerFator("12"), lerFator("0,5"), lerFator("0"), lerFator(""), lerFator("1,23456"), lerFator("abc")]).toEqual([12, 0.5, null, null, null, null]);
  });
});
