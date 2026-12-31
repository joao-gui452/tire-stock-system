import { medidaDePneu, quantidadeEmEstoque, type Categoria } from "@borracharia/shared";
import { describe, expect, it } from "vitest";
import { completarParcela, custoDoItem, custoPorUnidade, ratear, variacao } from "./calculo.js";
import { casarItem, descricaoMudou, eanDaUnidade, sugerirFator, sugerirNovo, sugerirProdutos, type Apelido, type ProdutoCadastro } from "./casamento.js";
import { agrupar, codigosAmbiguos, revisarItens, type ContextoRevisao, type LinhaItemNota, type ProdutoDaNota } from "./revisao.js";

describe("dinheiro", () => {
  it("o rateio sempre fecha com o total", () => {
    let semente = 7;
    const aleatorio = (max: number): number => (semente = (semente * 48271) % 2147483647) % max;
    for (let k = 0; k < 300; k++) {
      const pesos = Array.from({ length: 1 + aleatorio(40) }, () => aleatorio(1_000_000_000));
      const total = aleatorio(1_000_000_000);
      const partes = ratear(total, pesos);
      expect(partes.reduce((s, p) => s + p, 0)).toBe(total);
      expect(partes.every((p) => Number.isSafeInteger(p) && p >= 0)).toBe(true);
    }
    expect(ratear(10, [0, 0, 0])).toEqual([4, 3, 3]);
    expect(ratear(100, [0, 50])).toEqual([0, 100]);
    expect(completarParcela(5, [3, 3], [1, 1])).toBeNull();
  });
  it("custo com e sem cada parcela; custo zero vira null", () => {
    const i = { valorProduto: 10_000, valorDesconto: 500, valorFrete: 300, valorSeguro: 20, valorOutras: 10, valorIpi: 700, valorSt: 900 };
    expect(custoDoItem(i, { incluirFrete: true, incluirIpi: true, incluirSt: true })).toBe(11_430);
    expect(custoDoItem(i, { incluirFrete: false, incluirIpi: false, incluirSt: false })).toBe(9_500);
    expect(custoPorUnidade(1000, 3)).toBe(333);
    expect(custoPorUnidade(5, 2)).toBe(3);
    expect(custoPorUnidade(0, 2)).toBeNull();
    expect(variacao(null, 5)).toBeNull();
    expect(variacao(100, 120)).toBeCloseTo(0.2);
  });
});

describe("quantidade no estoque", () => {
  it("multiplica exato e só aceita inteiro", () => {
    expect(quantidadeEmEstoque(2, 12)).toBe(24);
    expect(quantidadeEmEstoque(2.5, 2)).toBe(5);
    expect(quantidadeEmEstoque(0.1, 30)).toBe(3); // 0,1 × 30 em ponto flutuante não daria 3
    expect(quantidadeEmEstoque(10, 0.5)).toBe(5);
    for (const [q, f] of [[2.5, 1], [1, 0.3], [0, 1], [1, 0], [1, 100_001], [1, 0.00001]] as const) expect(quantidadeEmEstoque(q, f)).toBeNull();
  });
});

describe("medida de pneu", () => {
  it("escritas diferentes da mesma medida", () => {
    for (const t of ["PNEU 175/70R13 82T", "Pneu 1757013", "Pneu 175/70 R 13", "PNEU 175/70-13", "pneu 175 70 13", "175/70ZR13"]) expect(medidaDePneu(t)).toBe("175/70R13");
    expect(medidaDePneu("PNEU 90/90-18 MOTO")).toBe("90/90R18");
    expect(medidaDePneu("PNEU 295/80R22.5")).toBe("295/80R22.5");
    expect(medidaDePneu("PNEU 185R14C 8PR")).toBe("185R14");
    expect(medidaDePneu("PNEU 10.00R20")).toBe(medidaDePneu("PNEU 1000R20"));
    expect(medidaDePneu("PNEU 31X10.50R15 AT")).toBe("31x10.5R15");
  });
  it("não inventa medida em óleo, bateria ou código", () => {
    for (const t of ["OLEO 5W30 12X1L", "BATERIA 60AH 12V", "VALVULA TR413", "FILTRO 1234567", "Câmara de ar 14"]) expect(medidaDePneu(t)).toBeNull();
  });
});

const produto = (id: string, nome: string, extra: Partial<ProdutoDaNota> = {}): ProdutoDaNota => ({ id, nome, codigo: null, ean: null, saldo: 0, custo: null, atributos: {}, ativo: true, ...extra });
const item = (descricao: string, extra: Partial<Parameters<typeof casarItem>[0]> = {}) => ({
  codigoFornecedor: "X1", ean: null, eanTributavel: null, descricao, unidade: "UN", unidadeTributavel: "UN", quantidade: 1, quantidadeTributavel: 1, ...extra,
});
const p13 = produto("p13", "Pneu 1757013", { atributos: { largura: 175, perfil: 70, aro: 13 } });
const p14 = produto("p14", "Pneu 1757014", { ean: "7890000000017", codigo: "X1" });
const semApelido = new Map<string, Apelido>();

describe("casamento", () => {
  it("apelido, EAN e código resolvem, nessa ordem", () => {
    const oleo = produto("oleo", "Óleo 5W30", { codigo: "X1", ean: "7890000000017" });
    const outro = produto("outro", "Óleo 20W50");
    const i = item("OLEO 5W30", { ean: "7890000000017" });
    const apelido = new Map([["X1", { produtoId: "outro", fator: 1, unidade: "UN", descricao: "OLEO" }]]);
    expect(casarItem(i, [oleo, outro], apelido)).toMatchObject({ produtoId: "outro", metodo: "APELIDO", conferido: true });
    expect(casarItem(i, [oleo, outro], semApelido)).toMatchObject({ produtoId: "oleo", metodo: "EAN" });
    expect(casarItem({ ...i, ean: null }, [oleo, outro], semApelido)).toMatchObject({ produtoId: "oleo", metodo: "CODIGO" });
  });
  it("descrição parecida nunca resolve sozinha, só sugere", () => {
    expect(casarItem(item("PNEU 1757013"), [p13], semApelido)).toBeNull();
    expect(sugerirProdutos("PNEU 175/70R13 82T XL MARCA QUALQUER TOURING", [p14, p13]).map((s) => s.produtoId)).toEqual(["p13"]);
  });
  it("sugere bateria e óleo mesmo com amperagem e viscosidade escritas de outro jeito", () => {
    const cadastro = [produto("b", "Bateria Moura 60A"), produto("o", "Óleo 5W-30 sintético 1L"), produto("x", "Válvula")];
    expect(sugerirProdutos("BATERIA 60AH 12V SELADA LIVRE MANUT", cadastro).map((s) => s.produtoId)).toEqual(["b"]);
    expect(sugerirProdutos("OLEO MOTOR 5W30 SINTETICO 1L CX C/12", cadastro)[0]?.produtoId).toBe("o");
  });
  it("óleo na nota não sugere filtro, nem pelo código igual ao do fornecedor", () => {
    const filtro = produto("f", "Filtro de óleo blindado", { codigo: "X1" });
    expect(sugerirProdutos("OLEO 5W30 1L", [filtro])).toEqual([]);
    expect(casarItem(item("OLEO 5W30 1L"), [filtro], semApelido)).toBeNull();
    expect(sugerirProdutos("FILTRO OLEO BLINDADO PSL55", [filtro, produto("o", "Óleo 5W30")]).map((s) => s.produtoId)).toEqual(["f"]);
  });
  it("medida diferente derruba apelido, EAN, código e sugestão", () => {
    const i = item("PNEU 175/70R13", { ean: "7890000000017" });
    expect(casarItem(i, [p14], new Map([["X1", { produtoId: "p14", fator: 1, unidade: "UN", descricao: "" }]]))).toBeNull();
    expect(sugerirProdutos("PNEU 1757013", [p14])).toEqual([]);
  });
  it("código interno igual por coincidência, com nome sem nada em comum, não resolve", () => {
    expect(casarItem(item("VALVULA TR413"), [produto("b", "Bateria Moura 60A", { codigo: "X1" })], semApelido)).toBeNull();
  });
  it("mudança de unidade no mesmo código pede o fator de novo", () => {
    const apelido = new Map([["X1", { produtoId: "o", fator: 1, unidade: "UN", descricao: "OLEO 5W30" }]]);
    expect(casarItem(item("OLEO 5W30 CX C/12", { unidade: "CX" }), [produto("o", "Óleo 5W30")], apelido)).toMatchObject({ metodo: "APELIDO", fator: 12, conferido: false });
  });
  it("fator sugerido", () => {
    expect(sugerirFator(item("PNEU"))).toEqual({ fator: 1, conferido: true });
    expect(sugerirFator(item("OLEO 1L CX C/12", { unidade: "CX", unidadeTributavel: "CX" }))).toEqual({ fator: 12, conferido: false });
    expect(sugerirFator(item("OLEO 12X1L", { unidade: "CX", unidadeTributavel: "LT" }))).toEqual({ fator: 12, conferido: false });
    expect(sugerirFator(item("OLEO", { unidade: "CX", quantidade: 2, quantidadeTributavel: 48 }))).toEqual({ fator: 24, conferido: false });
    expect(sugerirFator(item("VALVULA C/100"))).toEqual({ fator: 100, conferido: false });
    expect(sugerirFator(item("GRAXA", { unidade: "KG", unidadeTributavel: "KG" }))).toEqual({ fator: 1, conferido: false });
  });
  it("EAN aprendido é sempre o da unidade do estoque", () => {
    const i = { ean: "caixa", eanTributavel: "unidade", quantidade: 2, quantidadeTributavel: 24 };
    expect(eanDaUnidade(i, 1)).toBe("caixa");
    expect(eanDaUnidade(i, 12)).toBe("unidade");
    expect(eanDaUnidade(i, 6)).toBeNull();
  });
  it("percebe código reaproveitado", () => {
    expect(descricaoMudou("PNEU 175/70R13 TOURING", "PNEU 175/70R13 82T TOURING")).toBe(false);
    expect(descricaoMudou("PNEU 175/70R13", "PNEU 175/70R14")).toBe(true);
    expect(descricaoMudou("BATERIA MOURA 60", "VALVULA TR413")).toBe(true);
  });
  it("produto novo: categoria pelo NCM e atributos pelo nome", () => {
    const num = (chave: string) => ({ id: "x", chave, rotulo: chave, tipo: "numero" as const, opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true });
    const categorias = [{ id: "c", nome: "Pneu", grupo: null, ordem: 1, ativa: true, totalProdutos: 0, atributos: [num("aro"), num("largura"), num("perfil")] }] as Categoria[];
    expect(sugerirNovo({ descricao: "PNEU 205/55R16 91V SPORT", ncm: "40111000" }, categorias)).toEqual({
      nome: "Pneu 205/55R16 91V Sport", categoria: "Pneu", atributos: { largura: 205, perfil: 55, aro: 16 }, unidade: "un",
    });
    expect(sugerirNovo({ descricao: "BATERIA", ncm: "85071000" }, categorias).categoria).toBeNull();
  });
  it("NCM de filtro e de fluidos sugere a categoria só se ela existir", () => {
    const cat = (nome: string) => ({ id: nome, nome, grupo: null, ordem: 1, ativa: true, totalProdutos: 0, atributos: [] }) as Categoria;
    const sugerida = (ncm: string, categorias: Categoria[]) => sugerirNovo({ descricao: "ITEM", ncm }, categorias).categoria;
    const novas = [cat("Filtro"), cat("Fluidos e sprays"), cat("Óleo")];
    expect(["84212300", "84213100", "38190000", "38200000", "84212990"].map((n) => sugerida(n, novas))).toEqual(["Filtro", "Filtro", "Fluidos e sprays", "Fluidos e sprays", null]);
    expect(["84212300", "38190000"].map((n) => sugerida(n, [cat("Óleo"), cat("Outros")]))).toEqual([null, null]);
  });
});

const linha = (nItem: number, extra: Partial<LinhaItemNota> = {}): LinhaItemNota => ({
  nItem, codigoFornecedor: `C${nItem}`, ean: null, eanTributavel: null, descricao: "OLEO 5W30", ncm: "27101932", cfop: "5102", unidade: "UN",
  quantidade: 2, quantidadeTributavel: 2, valorUnitario: 50, valorProduto: 100, valorDesconto: 0, valorFrete: 0, valorSeguro: 0, valorOutras: 0, valorIpi: 0, valorSt: 0,
  compoeTotal: true, destino: "PRODUTO", metodo: "MANUAL", produtoId: "o", produtoNovo: null, motivoIgnorar: null, fatorConversao: 1, fatorConferido: true,
  custoConferidoDe: null, custoConferidoPara: null, quantidadeFinal: null, custoFinal: null, custoAnterior: null, ...extra,
});
const ctx = (custo: number | null, extra: Partial<ContextoRevisao> = {}): ContextoRevisao => ({
  status: "PENDENTE", opcoes: { incluirFrete: true, incluirIpi: true, incluirSt: true }, produtos: new Map([["o", produto("o", "Óleo 5W30", { custo })]]),
  apelidos: new Map(), nomesUsados: new Set(["óleo 5w30"]), variacaoMaximaPct: 15, ...extra,
});
const codigos = (l: LinhaItemNota, c: ContextoRevisao): string[] => revisarItens([l], c)[0]?.pendencias.map((p) => p.codigo) ?? [];

describe("revisão", () => {
  it("junta linhas do mesmo produto pelo custo total", () => {
    const g = agrupar([linha(1), linha(2, { quantidade: 1, valorProduto: 20 })], ctx(null).opcoes).get("p:o");
    expect(g).toMatchObject({ quantidade: 3, custoUnitario: 40 });
  });
  it("custo muda até 15 % sem pedir; acima disso pede, e a conferência vale só para aquele valor", () => {
    expect(codigos(linha(1), ctx(44))).toEqual([]); // 50 sobre 44 = 13,6 %
    expect(codigos(linha(1), ctx(40))).toEqual(["CUSTO"]);
    expect(codigos(linha(1), ctx(70))).toEqual(["CUSTO"]);
    expect(codigos(linha(1, { custoConferidoDe: 40, custoConferidoPara: 50 }), ctx(40))).toEqual([]);
    expect(codigos(linha(1, { custoConferidoDe: 40, custoConferidoPara: 50, valorFrete: 10 }), ctx(40))).toEqual(["CUSTO"]);
    expect(codigos(linha(1, { custoConferidoDe: 40, custoConferidoPara: 50 }), ctx(20))).toEqual(["CUSTO"]);
    expect(codigos(linha(1), ctx(null))).toEqual([]);
  });
  it("pendências de destino, fator, quantidade, produto inativo e nome repetido", () => {
    expect(codigos(linha(1, { destino: "PENDENTE", produtoId: null }), ctx(50))).toEqual(["DESTINO"]);
    expect(codigos(linha(1, { fatorConferido: false }), ctx(50))).toEqual(["FATOR"]);
    expect(codigos(linha(1, { quantidade: 2.5 }), ctx(50))).toEqual(["QUANTIDADE"]);
    expect(codigos(linha(1), ctx(50, { produtos: new Map([["o", produto("o", "Óleo", { ativo: false, custo: 50 })]]) }))).toEqual(["PRODUTO"]);
    const novo = { codigo: null, nome: " óleo 5W30 ", categoria: "Óleo", atributos: {}, atributosNa: [], veiculo: null, unidade: "un" as const, precoTabela: null, estoqueMinimo: 0 };
    expect(codigos(linha(1, { destino: "NOVO", produtoId: null, produtoNovo: novo }), ctx(50))).toEqual(["PRODUTO"]);
    expect(codigos(linha(1, { destino: "IGNORADO", produtoId: null, motivoIgnorar: "brinde" }), ctx(50))).toEqual([]);
  });
  it("código usado para produtos diferentes na mesma nota não é aprendido", () => {
    const a = linha(1, { codigoFornecedor: "Z" });
    expect(codigosAmbiguos([a, linha(2, { codigoFornecedor: "Z" })]).size).toBe(0);
    expect([...codigosAmbiguos([a, linha(2, { codigoFornecedor: "Z", produtoId: "p" })])]).toEqual(["Z"]);
  });
});
