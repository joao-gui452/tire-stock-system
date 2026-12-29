import { describe, expect, it } from "vitest";
import { vendaInputSchema } from "@borracharia/shared";
import { resumirCarrinho } from "./venda-calculos";
import { conferirItens, montarVenda, quantidadeNaVenda, somarUm, temProblema, tirarUm, type ItemVenda, type ProdutoDaVenda } from "./venda-itens";

const ID = "3f0c1b8e-5a0e-4c39-9a51-0d8f7a1f2b11";
const OUTRO = "7d9a2c44-1f7b-4a86-8a6e-3b1c5d2e9f22";
const pneu: ProdutoDaVenda = { id: ID, nome: "Pneu", saldo: 2, precoTabela: 300, custo: 200 };
const semPreco: ProdutoDaVenda = { id: OUTRO, nome: "Bico", saldo: 9, precoTabela: null, custo: null };
const catalogo = (...ps: ProdutoDaVenda[]) => new Map(ps.map((p) => [p.id, p]));
const conferir = (itens: readonly ItemVenda[], ...ps: ProdutoDaVenda[]) => {
  const [l] = conferirItens(itens, catalogo(...ps));
  if (!l) throw new Error("sem item");
  return l;
};
const com = (p: ProdutoDaVenda, mudanca: Partial<ItemVenda> = {}) => somarUm([], p).map((i) => ({ ...i, ...mudanca }));

describe("quantidade", () => {
  it("soma até o estoque e devolve a mesma lista quando não dá mais", () => {
    const um = somarUm([], pneu);
    const dois = somarUm(um, pneu);
    expect([um, dois].map((l) => quantidadeNaVenda(l, ID))).toEqual([1, 2]);
    expect(somarUm(dois, pneu)).toBe(dois);
    expect(somarUm([], { ...pneu, saldo: 0 })).toEqual([]);
  });
  it("tirar a última unidade tira o item, sem mexer nos outros", () => {
    const itens = somarUm(somarUm(somarUm([], pneu), pneu), semPreco);
    expect(quantidadeNaVenda(tirarUm(itens, ID), ID)).toBe(1);
    expect(tirarUm(tirarUm(itens, ID), ID).map((i) => i.produtoId)).toEqual([OUTRO]);
  });
});

describe("conferirItens", () => {
  it("preço de tabela não pede motivo", () => {
    const l = conferir(com(pneu), pneu);
    expect(l).toMatchObject({ precoUnitario: 300, textoPreco: "300,00", difere: false, erros: {}, impedimento: null });
    expect(temProblema(l)).toBe(false);
  });
  it("preço diferente pede motivo, para menos e para mais", () => {
    for (const preco of ["280", "1.234,56"]) {
      expect(conferir(com(pneu, { preco }), pneu).erros).toEqual({ motivo: "Informe o motivo do preço" });
      expect(conferir(com(pneu, { preco, motivo: "à vista" }), pneu).erros).toEqual({});
    }
    expect(conferir(com(pneu, { preco: "280", motivo: "ab" }), pneu).erros.motivo).toContain("ao menos 3");
  });
  it("sem preço de tabela: pede preço e motivo, e conta zero no total", () => {
    const l = conferir(com(semPreco), semPreco);
    expect(l.erros).toEqual({ preco: "Informe o preço", motivo: "Informe o motivo do preço" });
    expect(resumirCarrinho([l]).total).toBe(0);
  });
  it("recusa preço inválido, negativo ou com mais de duas casas", () => {
    for (const preco of ["abc", "-5", "1,234", "2000000"]) expect(conferir(com(pneu, { preco }), pneu).erros.preco, preco).toBeDefined();
  });
  it("quantidade em branco ou zero falta preencher", () => {
    for (const quantidade of [null, 0]) expect(conferir(com(pneu, { quantidade }), pneu).erros.quantidade).toBe("Informe a quantidade");
  });
  it("estoque que baixou, acabou ou produto que saiu impedem a venda", () => {
    const itens = com(pneu, { quantidade: 2 });
    expect(conferir(itens, { ...pneu, saldo: 1 }).impedimento).toBe("Só há 1 em estoque");
    expect(conferir(itens, { ...pneu, saldo: 0 }).impedimento).toContain("Acabou o estoque");
    expect(conferir(itens).impedimento).toContain("não está mais à venda");
  });
  it("tabela que mudou: segue o preço novo e avisa; preço digitado fica e passa a pedir motivo", () => {
    expect(conferir(com(pneu), { ...pneu, precoTabela: 320 })).toMatchObject({ precoUnitario: 320, tabelaAntes: { valor: 300 }, erros: {} });
    expect(conferir(com(pneu, { preco: "300" }), { ...pneu, precoTabela: 320 })).toMatchObject({ precoUnitario: 300, tabelaAntes: null, difere: true });
  });
  it("catálogo ainda carregando não acusa nada", () => {
    expect(conferirItens(com(pneu, { quantidade: 2 }), null)[0]).toMatchObject({ precoUnitario: 300, impedimento: null, tabelaAntes: null });
  });
});

describe("montarVenda", () => {
  it("manda motivo só onde o preço difere e passa no schema da API", () => {
    const itens = [...com(pneu, { motivo: "sobrou de antes" }), ...com(semPreco, { preco: "12,5", motivo: " combinado " })];
    const pedido = montarVenda(conferirItens(itens, catalogo(pneu, semPreco)), null);
    expect(pedido.itens).toEqual([
      { produtoId: ID, quantidade: 1, precoUnitario: 300, motivoPreco: null },
      { produtoId: OUTRO, quantidade: 1, precoUnitario: 12.5, motivoPreco: "combinado" },
    ]);
    expect(vendaInputSchema.safeParse(pedido).success).toBe(true);
  });
});
