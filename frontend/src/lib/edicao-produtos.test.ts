import { describe, expect, it } from "vitest";
import { NAO_SE_APLICA, produtoLoteSchema, type Categoria, type CategoriaAtributo, type Produto } from "@borracharia/shared";
import {
  campoDaColuna, editarCelula, interpretar, lerNumero, marcarRecusas, montarLote, mostrarValor, resolverConflitos, resumirPendencias, situacaoDaCelula, textoDoValor, tirarSalvas,
  type CampoEditavel, type Pendencias,
} from "./edicao-produtos";

const attr = (chave: string, extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo => ({ id: chave, chave, rotulo: chave, tipo: "numero", opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true, ...extra });
const cat: Categoria = {
  id: "c", nome: "Pneu", grupo: null, ordem: 1, ativa: true, totalProdutos: 1,
  atributos: [attr("aro", { rotulo: "Aro", sufixo: '"', obrigatorio: true }), attr("uso", { rotulo: "Uso", tipo: "lista", opcoes: ["Sim", "Não"] }), attr("marca", { tipo: "texto" }), attr("velho", { ativo: false })],
};
const ID = "3f0c1f5e-7a52-4a57-9d0e-1c2b3a4d5e6f";
const prod = (extra: Partial<Produto> = {}): Produto => ({
  id: ID, nome: "Pneu A", codigo: null, categoria: "Pneu", categoriaId: "c", atributos: {}, atributosNa: [], medida: null, veiculo: null, unidade: "un", fornecedorId: null,
  custo: null, precoTabela: 300, estoqueMinimo: 2, ativo: true, saldo: 5, margem: null, pendencias: ["CUSTO"], ...extra,
});
const campo = (chave: string): CampoEditavel => {
  const c = campoDaColuna(chave, cat);
  if (!c) throw new Error(`${chave} deveria ser editável`);
  return c;
};
const editar = (pend: Pendencias, chave: string, texto: string, p = prod()) => editarCelula(pend, p, campo(chave), texto, cat).pendencias;

describe("lerNumero", () => {
  it.each([
    ["12,5", 12.5], ["1.234,56", 1234.56], ["R$ 1.234,56", 1234.56], ["R$\u00a01.234,56", 1234.56], ["1234,56", 1234.56], ["1.234", 1234], ["1.234.567", 1234567],
    ["12.5", 12.5], ["1234.56", 1234.56], ["0.500", 0.5], ["12,", 12], ["-3", -3], ["  ", null], ["", null],
    ["abc", undefined], ["1,234.56", undefined], ["12,3,4", undefined], ["1.23,4", undefined], ["60A", undefined],
  ])("%s", (texto, esperado) => expect(lerNumero(texto)).toBe(esperado));
});

describe("campoDaColuna", () => {
  it("nome, estoque, margem e atributo oculto ou de outra categoria não são editáveis", () => {
    for (const c of ["nome", "estoque", "margem", "medida", "attr:velho", "attr:outro", "constructor"]) expect(campoDaColuna(c, cat), c).toBeNull();
    expect(campoDaColuna("attr:aro", undefined)).toBeNull();
  });
});

describe("interpretar, com as regras do servidor", () => {
  const erro = (chave: string, texto: string) => interpretar(campo(chave), texto, cat).erro;
  it("dinheiro: até 2 casas, não negativo, vazio limpa", () => {
    expect(interpretar(campo("custo"), "1.234,56", cat)).toEqual({ valor: 1234.56, erro: null });
    expect(interpretar(campo("custo"), " ", cat)).toEqual({ valor: null, erro: null });
    expect(erro("custo", "1,239")).toBe("Use no máximo 2 casas decimais");
    expect(erro("custo", "-1")).toMatch(/mínimo 0/);
    expect(erro("custo", "dez")).toBe("Digite um valor, como 1.234,56");
  });
  it("estoque mínimo: inteiro e não pode ficar vazio", () => {
    expect(erro("minimo", "4")).toBeNull();
    expect(erro("minimo", "4,5")).toBe("Use um número inteiro");
    expect(erro("minimo", "")).toBe("Preencha este campo");
  });
  it("atributos: número, opção da lista, e obrigatório não pode ser limpo", () => {
    expect(erro("attr:aro", "x")).toBe("Digite um número");
    expect(erro("attr:aro", "")).toMatch(/obrigatório/);
    expect(erro("attr:uso", "Talvez")).toMatch(/não é uma opção/);
    expect(interpretar(campo("attr:marca"), "  Moura ", cat)).toEqual({ valor: "Moura", erro: null });
  });
});

it("mostrar e editar o mesmo valor", () => {
  expect([textoDoValor(campo("preco"), 1234.5), mostrarValor(campo("preco"), 1234.5).replace(/\s/g, " ")]).toEqual(["1234,50", "R$ 1.234,50"]);
  expect([textoDoValor(campo("attr:aro"), 13.5), mostrarValor(campo("attr:aro"), 13.5), mostrarValor(campo("attr:aro"), null)]).toEqual(["13,5", '13,5"', ""]);
});

describe("pendências", () => {
  it("guarda só o que mudou e some ao voltar ao valor gravado", () => {
    let p = editar({}, "custo", "200");
    p = editar(p, "preco", "310");
    expect(p[ID]?.celulas.custo).toMatchObject({ de: null, para: 200, erro: null });
    p = editar(editar(p, "preco", "300,00"), "custo", "");
    expect(p).toEqual({});
  });
  it("texto inválido fica guardado para corrigir e conta como erro", () => {
    const p = editar({}, "custo", "dez");
    expect(p[ID]?.celulas.custo?.texto).toBe("dez");
    expect(resumirPendencias(p)).toEqual({ produtos: 1, erros: [{ produto: "Pneu A", rotulo: "Custo", mensagem: "Digite um valor, como 1.234,56" }], conflitos: [] });
  });
  it("a base é o valor de quando começou a editar, mesmo se o produto recarregar", () => {
    const p = editar(editar({}, "preco", "310"), "preco", "320", prod({ precoTabela: 999 }));
    expect(p[ID]?.celulas.preco).toMatchObject({ de: 300, para: 320 });
  });
  it("monta o pedido no formato da API", () => {
    const lote = montarLote(editar(editar(editar({}, "custo", "200"), "minimo", "4"), "attr:aro", "13"), "Completar cadastro");
    expect(lote).toEqual({ motivo: "Completar cadastro", itens: [{ id: ID, custo: { de: null, para: 200 }, estoqueMinimo: { de: 2, para: 4 }, atributos: { aro: { de: null, para: 13 } } }] });
    expect(produtoLoteSchema.safeParse(lote).success).toBe(true);
  });
});

describe("não se aplica na célula", () => {
  const marcar = (pend: Pendencias, p = prod()) => editarCelula(pend, p, campo("attr:aro"), NAO_SE_APLICA, cat).pendencias;
  const situacao = (pend: Pendencias, p = prod(), chave = "attr:aro") => situacaoDaCelula(p, pend[ID], campo(chave));
  it("marca, mostra e monta o pedido da API, até no obrigatório", () => {
    const p = marcar({});
    expect(situacao(p)).toMatchObject({ mostrar: "Não se aplica", entrada: NAO_SE_APLICA, falta: false, erro: null, alterada: { antes: "" } });
    const lote = montarLote(p, "Não tem");
    expect(lote.itens).toEqual([{ id: ID, atributos: { aro: { de: null, para: { naoSeAplica: true } } } }]);
    expect(produtoLoteSchema.safeParse(lote).success).toBe(true);
  });
  it("desfazer some das pendências; sobre o já gravado, preencher ou limpar parte da marca", () => {
    expect(editar(marcar({}), "attr:aro", "13")[ID]?.celulas["attr:aro"]).toMatchObject({ de: null, para: 13 });
    const gravado = prod({ atributosNa: ["aro", "marca"] });
    expect(marcar(editar({}, "attr:aro", "13", gravado), gravado)).toEqual({});
    expect(editar({}, "attr:marca", "", gravado)[ID]?.celulas["attr:marca"]).toMatchObject({ de: NAO_SE_APLICA, para: null });
  });
  it("preço e custo não podem ser dispensados", () => {
    expect(interpretar(campo("custo"), NAO_SE_APLICA, cat).erro).toBe("Custo não pode ser dispensado");
    expect(situacao({}, prod(), "custo").podeDispensar).toBe(false);
  });
  it("conflito vindo do servidor compara a marca pelo conteúdo", () => {
    const c = marcarRecusas(marcar({}), { conflitos: [{ id: ID, nome: "Pneu A", campo: "attr:aro", atual: { naoSeAplica: true } }] });
    expect(c[ID]?.celulas["attr:aro"]?.erro).toBe("Outra pessoa mudou para Não se aplica");
    expect(resolverConflitos(c, "meus")).toEqual({});
  });
  it("o vazio opcional não é parada do Tab", () => {
    const opcional = { ...cat, atributos: [attr("cor", { cobrar: false })] };
    const c = campoDaColuna("attr:cor", opcional);
    expect(c && situacaoDaCelula(prod(), undefined, c).falta).toBe(false);
  });
});

describe("recusas do servidor", () => {
  const p = editar(editar({}, "preco", "310"), "attr:aro", "13");
  it("marca a célula inválida; sem campo, marca o produto todo", () => {
    expect(resumirPendencias(marcarRecusas(p, { invalidos: [{ id: ID, campo: "attr:aro", mensagem: "Não" }] })).erros).toEqual([{ produto: "Pneu A", rotulo: "Aro", mensagem: "Não" }]);
    expect(resumirPendencias(marcarRecusas(p, { invalidos: [{ id: ID, campo: null, mensagem: "Sumiu" }] })).erros).toHaveLength(2);
    expect(marcarRecusas(p, { invalidos: [{ id: "outro", campo: "custo", mensagem: "x" }] })).toEqual(p);
  });
  it("conflito: manter os meus passa a partir do valor novo; usar os do sistema desiste só da célula", () => {
    const c = marcarRecusas(p, { conflitos: [{ id: ID, nome: "Pneu A", campo: "precoTabela", atual: 305 }] });
    expect(c[ID]?.celulas.preco?.erro?.replace(/\s/g, " ")).toBe("Outra pessoa mudou para R$ 305,00");
    expect(resumirPendencias(c)).toMatchObject({ erros: [], conflitos: [{ produto: "Pneu A", rotulo: "Preço" }] });
    expect(resolverConflitos(c, "meus")[ID]?.celulas.preco).toEqual({ ...p[ID]?.celulas.preco, de: 305 });
    expect(Object.keys(resolverConflitos(c, "sistema")[ID]?.celulas ?? {})).toEqual(["attr:aro"]);
    expect(editar(c, "preco", "306")[ID]?.celulas.preco).toMatchObject({ de: 305, para: 306, erro: null });
  });
  it("depois de salvar, só fica o que mudou durante o envio", () => {
    expect(tirarSalvas(p, p)).toEqual({});
    expect(tirarSalvas(editar(p, "preco", "315"), p)[ID]?.celulas).toEqual({ preco: { ...p[ID]?.celulas.preco, de: 310, para: 315, texto: "315" } });
  });
});
