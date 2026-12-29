import { describe, expect, it } from "vitest";
import { direcaoDaNavegacao, voltaParaLista } from "./direcao-navegacao";

const porLink = (de: string, para: string) => direcaoDaNavegacao({ de, para, historico: null });

describe("direcaoDaNavegacao por link ou botão", () => {
  it.each([
    ["/", "/produtos"],
    ["/produtos", "/produtos/1"],
    ["/produtos", "/produtos/novo"],
    ["/produtos/incompletos", "/produtos/1"],
    ["/estoque/notas-fiscais", "/estoque/notas-fiscais/1"],
    ["/vendas/nova", "/vendas/1"],
    ["/vendas/1", "/clientes/2"],
    ["/produtos", "/vendas"],
    ["/vendas/1", "/clientes"],
  ])("%s para %s avança", (de, para) => expect(porLink(de, para)).toBe("avancar"));

  it.each([
    ["/produtos/1", "/produtos"],
    ["/produtos/1", "/produtos/incompletos"],
    ["/vendas/nova", "/vendas"],
    ["/estoque/notas-fiscais/1", "/estoque/notas-fiscais"],
    ["/produtos", "/"],
    ["/clientes/2", "/"],
  ])("%s para %s volta", (de, para) => expect(porLink(de, para)).toBe("voltar"));

  it("nome parecido não é tela de dentro", () => expect(porLink("/vendas-antigas", "/vendas")).toBe("avancar"));
  it("lista e incompletos só trocam, nos dois sentidos", () => {
    expect(porLink("/produtos", "/produtos/incompletos")).toBe("trocar");
    expect(porLink("/produtos/incompletos", "/produtos")).toBe("trocar");
  });
});

describe("direcaoDaNavegacao pelo histórico", () => {
  it("entrada anterior volta, mesmo indo para uma tela de dentro", () => {
    expect(direcaoDaNavegacao({ de: "/clientes", para: "/vendas/1", historico: { de: 3, para: 2 } })).toBe("voltar");
  });
  it("entrada seguinte avança, mesmo indo para o Início", () => {
    expect(direcaoDaNavegacao({ de: "/produtos", para: "/", historico: { de: 1, para: 2 } })).toBe("avancar");
  });
  it("sem posição conhecida, decide pela hierarquia", () => {
    expect(direcaoDaNavegacao({ de: "/produtos/1", para: "/produtos", historico: { de: 0, para: 0 } })).toBe("voltar");
  });
  it("entre lista e incompletos continua sendo troca", () => {
    expect(direcaoDaNavegacao({ de: "/produtos/incompletos", para: "/produtos", historico: { de: 2, para: 1 } })).toBe("trocar");
  });
});

describe("voltaParaLista", () => {
  it("do produto para a lista, sim", () => expect(voltaParaLista("/produtos/1", "/produtos")).toBe(true));
  it("para o Início ou outra seção, não", () => {
    expect(voltaParaLista("/produtos", "/")).toBe(false);
    expect(voltaParaLista("/produtos", "/vendas")).toBe(false);
  });
});
