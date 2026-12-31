import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ItemNota, Nota, Produto } from "@borracharia/shared";
import { cnpjFicticio, CNPJ_FORNECEDOR, comDvGtin, nfeFicticia, type ItemFicticio, type NotaFicticia } from "../nota-fiscal/teste-nfe.js";

/** Integração com Postgres REAL (banco descartável com as migrations aplicadas). Roda só com TEST_DATABASE_URL. */
const temBanco = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!temBanco)("entrada por nota fiscal com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let s: typeof import("./notas-fiscais.service.js");
  let prod: typeof import("./produto.service.js");
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  let dono = { id: "", papel: "DONO" };
  let tokenDono = "";
  let tokenFuncionario = "";

  beforeAll(async () => {
    const nomeBanco = new URL(process.env.TEST_DATABASE_URL ?? "postgres://x/x").pathname.slice(1);
    if (!/teste|_f\d+|descartavel/i.test(nomeBanco)) throw new Error(`Recusando TRUNCATE no banco "${nomeBanco}": use um banco de teste`);
    ({ sql } = await import("../lib/db.js"));
    s = await import("./notas-fiscais.service.js");
    prod = await import("./produto.service.js");
    app = await (await import("../server.js")).buildServer();
    await app.ready();
  });
  beforeEach(async () => {
    await sql`TRUNCATE auditoria, produto_fornecedor_apelido, nota_fiscal_item, nota_fiscal, compra_item, compra, movimento_estoque, venda_item, venda, produto, fornecedor, usuario RESTART IDENTITY CASCADE`;
    const { signAcessoParaTeste } = await import("../assistente/teste-auth.js");
    const criar = async (nome: string, papel: "DONO" | "FUNCIONARIO") => {
      const [u] = await sql<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES (${nome}, ${`${papel.toLowerCase()}@teste.local`}, 'x', ${papel}) RETURNING id`;
      if (!u) throw new Error("sem usuário");
      return { id: u.id, token: signAcessoParaTeste(u.id, papel, nome) };
    };
    const d = await criar("Dono", "DONO");
    dono = { id: d.id, papel: "DONO" };
    tokenDono = d.token;
    tokenFuncionario = (await criar("Funcionário", "FUNCIONARIO")).token;
  });
  afterAll(async () => {
    await app.close();
    await sql.end();
  });

  const pneu: ItemFicticio = { cProd: "PN-1", xProd: "PNEU 175/70R13 82T TOURING", qCom: "4.0000", vProd: "800.00" };
  const importar = (itens: ItemFicticio[] = [pneu], n: Partial<NotaFicticia> = {}): Promise<Nota> => s.importarNota(nfeFicticia({ itens, ...n }), dono);
  const criarProduto = (nome: string, extra: Partial<Parameters<typeof prod.criarProduto>[0]> = {}): Promise<Produto> =>
    prod.criarProduto({ codigo: null, nome, categoria: "Outros", atributos: {}, atributosNa: [], veiculo: null, unidade: "un", fornecedorId: null, custo: null, precoTabela: null, estoqueMinimo: 0, ...extra }, dono.id);
  const fornecedorNovo = { tipo: "NOVO" as const, dados: { nome: "Pneus Exemplo", contato: null, prazoReposicaoDias: 5 } };
  const produtoNovo = { codigo: null, nome: "Pneu 1757013", categoria: "Pneu", atributos: { largura: 175, perfil: 70, aro: 13 }, atributosNa: [], veiculo: null, unidade: "un" as const, precoTabela: null, estoqueMinimo: 0 };
  const item = (n: Nota, nItem = 1): ItemNota => {
    const i = n.itens.find((x) => x.nItem === nItem);
    if (!i) throw new Error(`sem item ${nItem}`);
    return i;
  };
  const contar = async (): Promise<Record<string, number>> => {
    const [c] = await sql<Record<string, number>[]>`
      SELECT (SELECT COUNT(*)::int FROM movimento_estoque) AS movimentos, (SELECT COUNT(*)::int FROM compra) AS compras, (SELECT COUNT(*)::int FROM produto) AS produtos,
             (SELECT COUNT(*)::int FROM fornecedor) AS fornecedores, (SELECT COUNT(*)::int FROM produto_fornecedor_apelido) AS apelidos`;
    return c ?? {};
  };
  /** Nota de um pneu novo, pronta para confirmar. */
  const pronta = async (): Promise<Nota> => {
    const n = await importar();
    await s.atualizarNota(n.id, { fornecedor: fornecedorNovo });
    return s.atualizarItemNota(n.id, 1, { acao: "CRIAR", produto: produtoNovo, fator: 1 });
  };

  it("importar e revisar não mexe em estoque nem cadastro; confirmar grava tudo junto", async () => {
    const n = await pronta();
    expect(await contar()).toEqual({ movimentos: 0, compras: 0, produtos: 0, fornecedores: 0, apelidos: 0 });
    expect(n.pendencias).toEqual([]);

    const c = await s.confirmarNota(n.id, "Compra da semana", dono);
    expect(c).toMatchObject({ status: "CONFIRMADA", compraNumero: 1, motivoFinal: "Compra da semana", finalizadaPor: "Dono" });
    expect(item(c)).toMatchObject({ quantidadeEstoque: 4, custoNovo: 200, custoAnterior: null });
    expect(await contar()).toEqual({ movimentos: 1, compras: 1, produtos: 1, fornecedores: 1, apelidos: 1 });
    const [p] = await prod.listarProdutos({});
    expect(p).toMatchObject({ nome: "Pneu 1757013", saldo: 4, custo: 200, pendencias: ["PRECO"], atributos: { largura: 175, perfil: 70, aro: 13 } });
    const [m] = await sql`SELECT tipo, origem, motivo, preco_unitario FROM movimento_estoque`;
    expect(m).toEqual({ tipo: "COMPRA", origem: "nfe", motivo: "Compra da semana", precoUnitario: 200 });
    const [f] = await sql`SELECT nome, cnpj, prazo_reposicao_dias FROM fornecedor`;
    expect(f).toEqual({ nome: "Pneus Exemplo", cnpj: CNPJ_FORNECEDOR, prazoReposicaoDias: 5 });
    const motivos = await sql<{ motivo: string }[]>`SELECT DISTINCT motivo FROM auditoria WHERE acao <> 'IMPORTAR'`;
    expect(motivos.map((x) => x.motivo)).toEqual(["Compra da semana"]);
  });

  it("nota deixada pendente pela versão anterior, com produto novo sem `atributosNa`, ainda pode ser confirmada", async () => {
    const n = await pronta();
    await sql`UPDATE nota_fiscal_item SET produto_novo = produto_novo - 'atributosNa' WHERE nota_fiscal_id = ${n.id}`;
    expect(item(await s.obterNota(n.id)).produtoNovo?.atributosNa).toEqual([]);
    expect((await s.confirmarNota(n.id, "Compra da semana", dono)).status).toBe("CONFIRMADA");
  });

  it("não confirma com pendência e diz qual é", async () => {
    const n = await importar();
    await expect(s.confirmarNota(n.id, "Compra", dono)).rejects.toMatchObject({ statusHttp: 422, mensagem: expect.stringContaining("fornecedor") });
    await s.atualizarNota(n.id, { fornecedor: fornecedorNovo });
    await expect(s.confirmarNota(n.id, "Compra", dono)).rejects.toMatchObject({ mensagem: expect.stringContaining("Item 1") });
    await s.atualizarItemNota(n.id, 1, { acao: "IGNORAR", motivo: "uso próprio" });
    await expect(s.confirmarNota(n.id, "Compra", dono)).rejects.toMatchObject({ mensagem: expect.stringContaining("descarte") });
    expect(await contar()).toMatchObject({ movimentos: 0, compras: 0 });
  });

  it("aprende o código do fornecedor com o fator; na nota seguinte o item já vem pronto", async () => {
    const oleo = await criarProduto("Óleo 5W30 1L", { categoria: "Óleo", custo: 25 });
    const caixa: ItemFicticio = { cProd: "OL-12", xProd: "OLEO 5W30 1L CX C/12", uCom: "CX", qCom: "2.0000", vProd: "600.00", ncm: "27101932" };
    const n1 = await importar([caixa]);
    await s.atualizarNota(n1.id, { fornecedor: fornecedorNovo });
    expect(item(n1)).toMatchObject({ destino: "PENDENTE", fator: 12, fatorConferido: false });
    expect((await s.sugestoesDoItem(n1.id, 1)).produtos[0]?.produtoId).toBe(oleo.id);
    await expect(s.atualizarItemNota(n1.id, 1, { acao: "VINCULAR", produtoId: oleo.id, fator: 0.3 })).rejects.toMatchObject({ statusHttp: 422 });
    await s.atualizarItemNota(n1.id, 1, { acao: "VINCULAR", produtoId: oleo.id, fator: 12 });
    await s.confirmarNota(n1.id, "Compra", dono);
    expect((await prod.obterProduto(oleo.id)).saldo).toBe(24);

    const n2 = await importar([caixa], { numero: 4822 });
    expect(n2.fornecedor?.nome).toBe("Pneus Exemplo");
    expect(item(n2)).toMatchObject({ destino: "PRODUTO", metodo: "APELIDO", fator: 12, fatorConferido: true, pendencias: [] });

    // Mesmo código agora por unidade: o fator 12 não pode ser reaplicado sozinho.
    const n3 = await importar([{ ...caixa, uCom: "UN", xProd: "OLEO 5W30 1L" }], { numero: 4823 });
    expect(item(n3)).toMatchObject({ metodo: "APELIDO", fator: 1, fatorConferido: false });
    expect(item(n3).pendencias.map((p) => p.codigo)).toContain("FATOR");
  });

  it("casa por EAN aprendido e nunca com medida de pneu diferente", async () => {
    const ean = comDvGtin("789000000001");
    const n1 = await importar([{ ...pneu, cEAN: ean }]);
    await s.atualizarNota(n1.id, { fornecedor: fornecedorNovo });
    await s.atualizarItemNota(n1.id, 1, { acao: "CRIAR", produto: produtoNovo, fator: 1 });
    await s.confirmarNota(n1.id, "Compra", dono);
    const outro = cnpjFicticio("990000040001");
    expect(item(await importar([{ ...pneu, cProd: "Z", cEAN: ean }], { emitente: outro }))).toMatchObject({ destino: "PRODUTO", metodo: "EAN" });
    const n14 = await importar([{ ...pneu, xProd: "PNEU 175/70R14", cProd: "Z", cEAN: ean }], { emitente: outro, numero: 5 });
    expect(item(n14).destino).toBe("PENDENTE");
    expect((await s.sugestoesDoItem(n14.id, 1)).produtos).toEqual([]);
  });

  it("escolher um fornecedor existente reconhece os códigos dele e guarda o CNPJ ao confirmar", async () => {
    const p = await criarProduto("Pneu 1757013", { categoria: "Pneu" });
    const [f] = await sql<{ id: string }[]>`INSERT INTO fornecedor (nome) VALUES ('Pneus Exemplo Distribuidora Ltda') RETURNING id`;
    const fornecedorId = f?.id ?? "";
    await sql`INSERT INTO produto_fornecedor_apelido (fornecedor_id, codigo_fornecedor, produto_id, fator_conversao, unidade, descricao) VALUES (${fornecedorId}, 'PN-1', ${p.id}, 1, 'UN', 'PNEU 175/70R13')`;
    const n = await importar();
    expect(n).toMatchObject({ fornecedor: null, fornecedorSugeridoId: fornecedorId });
    const r = await s.atualizarNota(n.id, { fornecedor: { tipo: "EXISTENTE", fornecedorId } });
    expect(item(r)).toMatchObject({ destino: "PRODUTO", metodo: "APELIDO" });
    expect((await sql`SELECT cnpj FROM fornecedor`)[0]?.cnpj).toBeNull();
    await s.confirmarNota(n.id, "Compra", dono);
    expect((await sql`SELECT cnpj FROM fornecedor`)[0]?.cnpj).toBe(CNPJ_FORNECEDOR);
  });

  it("custo: parcelas ligadas e desligadas, conferência acima do limite e custo anterior guardado", async () => {
    const p = await criarProduto("Pneu 1757013", { categoria: "Pneu", custo: 190 });
    const n = await importar([{ ...pneu, vIPI: "40.00", vICMSST: "80.00" }], { frete: "20.00" });
    await s.atualizarNota(n.id, { fornecedor: fornecedorNovo });
    let r = await s.atualizarItemNota(n.id, 1, { acao: "VINCULAR", produtoId: p.id, fator: 1 });
    expect(item(r)).toMatchObject({ custoTotal: 940, custoNovo: 235 });
    expect(item(r).pendencias.map((x) => x.codigo)).toEqual(["CUSTO"]);
    await expect(s.confirmarNota(n.id, "Compra", dono)).rejects.toMatchObject({ statusHttp: 422 });
    await expect(s.atualizarItemNota(n.id, 1, { acao: "CONFERIR_CUSTO", custo: 234 })).rejects.toMatchObject({ statusHttp: 409 });
    r = await s.atualizarItemNota(n.id, 1, { acao: "CONFERIR_CUSTO", custo: 235 });
    expect(item(r).pendencias).toEqual([]);
    r = await s.atualizarNota(n.id, { incluirFrete: false, incluirIpi: false, incluirSt: false });
    expect(item(r)).toMatchObject({ custoNovo: 200, pendencias: [] });
    r = await s.atualizarNota(n.id, { incluirSt: true });
    expect(item(r).custoNovo).toBe(220);
    await s.atualizarItemNota(n.id, 1, { acao: "CONFERIR_CUSTO", custo: 220 });
    const c = await s.confirmarNota(n.id, "Compra", dono);
    expect(item(c)).toMatchObject({ custoNovo: 220, custoAnterior: 190 });
    expect((await prod.obterProduto(p.id)).custo).toBe(220);
  });

  it("duas linhas do mesmo produto viram um lançamento com a soma", async () => {
    const p = await criarProduto("Pneu 1757013", { categoria: "Pneu" });
    const n = await importar([pneu, { ...pneu, cProd: "PN-2", qCom: "1.0000", vProd: "250.00" }]);
    await s.atualizarNota(n.id, { fornecedor: fornecedorNovo });
    await s.atualizarItemNota(n.id, 1, { acao: "VINCULAR", produtoId: p.id, fator: 1 });
    await s.atualizarItemNota(n.id, 2, { acao: "VINCULAR", produtoId: p.id, fator: 1 });
    await s.confirmarNota(n.id, "Compra", dono);
    expect(await contar()).toMatchObject({ movimentos: 1, apelidos: 2 });
    expect(await prod.obterProduto(p.id)).toMatchObject({ saldo: 5, custo: 210 });
  });

  it("brinde vem ignorado, à vista, e pode ser incluído", async () => {
    const n = await importar([pneu, { cProd: "BR", xProd: "CALENDARIO", vProd: "10.00", cfop: "5910", ncm: "49100000" }]);
    expect(item(n, 2)).toMatchObject({ destino: "IGNORADO", motivoIgnorar: expect.stringContaining("Brinde"), pendencias: [] });
    expect(item(await s.atualizarItemNota(n.id, 2, { acao: "REABRIR" }), 2).destino).toBe("PENDENTE");
  });

  it("produto novo segue as regras do cadastro já na revisão", async () => {
    await criarProduto("Pneu 1757013", { categoria: "Pneu" });
    const n = await importar([pneu, { ...pneu, cProd: "PN-2" }]);
    const criar = (nItem: number, produto: typeof produtoNovo) => s.atualizarItemNota(n.id, nItem, { acao: "CRIAR", produto, fator: 1 });
    await expect(criar(1, { ...produtoNovo, nome: " PNEU 1757013 " })).rejects.toMatchObject({ statusHttp: 409 });
    await expect(criar(1, { ...produtoNovo, nome: "Outro", categoria: "Inexistente" })).rejects.toMatchObject({ statusHttp: 422 });
    await criar(1, { ...produtoNovo, nome: "Pneu novo" });
    await expect(criar(2, { ...produtoNovo, nome: "pneu NOVO" })).rejects.toMatchObject({ mensagem: expect.stringContaining("item 1") });
  });

  it("recusa a mesma nota pendente e lançada; descartada pode voltar como nota nova", async () => {
    const n = await pronta();
    await expect(importar()).rejects.toMatchObject({ codigo: "NOTA_DUPLICADA", statusHttp: 409, detalhes: { notaId: n.id } });
    await s.descartarNota(n.id, "Enviei errado", dono);
    await expect(s.confirmarNota(n.id, "Compra", dono)).rejects.toMatchObject({ statusHttp: 409 });
    await expect(s.atualizarNota(n.id, { incluirFrete: false })).rejects.toMatchObject({ statusHttp: 409 });

    const de_novo = await pronta();
    expect(de_novo.id).not.toBe(n.id);
    await s.confirmarNota(de_novo.id, "Compra", dono);
    await expect(importar()).rejects.toMatchObject({ codigo: "NOTA_DUPLICADA", mensagem: expect.stringContaining("entrada nº 1") });
    expect((await s.listarNotas()).map((x) => x.status).sort()).toEqual(["CONFIRMADA", "DESCARTADA"]);
  });

  it("envios simultâneos do mesmo XML criam uma nota só", async () => {
    const r = await Promise.allSettled(Array.from({ length: 5 }, () => importar()));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r) if (x.status === "rejected") expect(x.reason).toMatchObject({ codigo: "NOTA_DUPLICADA" });
  });

  it("confirmações simultâneas lançam uma vez só", async () => {
    const n = await pronta();
    const r = await Promise.allSettled(Array.from({ length: 5 }, () => s.confirmarNota(n.id, "Compra", dono)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r) if (x.status === "rejected") expect(x.reason).toMatchObject({ statusHttp: 409, mensagem: expect.stringContaining("entrada nº 1)") });
    expect(await contar()).toEqual({ movimentos: 1, compras: 1, produtos: 1, fornecedores: 1, apelidos: 1 });
  });

  it("falha no último passo desfaz tudo e a nota continua pendente", async () => {
    const n = await pronta();
    await sql.unsafe(`CREATE FUNCTION falhar_teste() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'falha proposital'; END; $$ LANGUAGE plpgsql;
      CREATE TRIGGER trg_falhar_teste BEFORE INSERT ON produto_fornecedor_apelido FOR EACH ROW EXECUTE FUNCTION falhar_teste();`);
    try {
      await expect(s.confirmarNota(n.id, "Compra", dono)).rejects.toThrow(/falha proposital/);
    } finally {
      await sql.unsafe("DROP TRIGGER trg_falhar_teste ON produto_fornecedor_apelido; DROP FUNCTION falhar_teste();");
    }
    expect(await contar()).toEqual({ movimentos: 0, compras: 0, produtos: 0, fornecedores: 0, apelidos: 0 });
    expect((await s.obterNota(n.id)).status).toBe("PENDENTE");
    await s.confirmarNota(n.id, "Compra", dono);
    expect(await contar()).toMatchObject({ movimentos: 1, compras: 1 });
  });

  it("nota finalizada é imutável no banco, e nenhuma pode ser apagada", async () => {
    const n = await pronta();
    await expect(sql`DELETE FROM nota_fiscal_item WHERE nota_fiscal_id = ${n.id}`).rejects.toThrow(/apagado/);
    await expect(sql`DELETE FROM nota_fiscal WHERE id = ${n.id}`).rejects.toThrow();
    await s.confirmarNota(n.id, "Compra", dono);
    await expect(sql`UPDATE nota_fiscal SET valor_total = 1 WHERE id = ${n.id}`).rejects.toThrow(/imutável/);
    await expect(sql`UPDATE nota_fiscal_item SET quantidade = 9 WHERE nota_fiscal_id = ${n.id}`).rejects.toThrow(/imutável/);
  });

  it("atributo com sublinhado na chave sobrevive ao rascunho do produto novo", async () => {
    const { criarCategoria, apagarCategoria } = await import("./categoria.service.js");
    const c = await criarCategoria({ nome: "Filtro da nota", grupo: null, motivo: "teste", atributos: [{ chave: "tipo_de_filtro", rotulo: "Tipo", tipo: "texto", opcoes: null, sufixo: null, obrigatorio: true, cobrar: true }] }, dono.id);
    try {
      const n = await importar([{ ...pneu, xProd: "FILTRO", ncm: "84212300" }]);
      const r = await s.atualizarItemNota(n.id, 1, { acao: "CRIAR", produto: { ...produtoNovo, nome: "Filtro A", categoria: c.nome, atributos: { tipo_de_filtro: "Ar" } }, fator: 1 });
      expect(item(r).produtoNovo?.atributos).toEqual({ tipo_de_filtro: "Ar" });
    } finally {
      await apagarCategoria(c.id, "fim do teste", dono.id);
    }
  });

  describe("API", () => {
    const chamar = (method: "GET" | "POST" | "PATCH", url: string, token: string | null, payload?: object) =>
      app.inject({ method, url: `/api/v1${url}`, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(payload ? { payload } : {}) });

    it("só o DONO acessa qualquer rota de nota", async () => {
      const n = await pronta();
      const rotas = [
        ["POST", "/notas-fiscais", { xml: "<x/>" }], ["GET", "/notas-fiscais"], ["GET", `/notas-fiscais/${n.id}`], ["PATCH", `/notas-fiscais/${n.id}`, { incluirFrete: false }],
        ["GET", `/notas-fiscais/${n.id}/itens/1/sugestoes`], ["PATCH", `/notas-fiscais/${n.id}/itens/1`, { acao: "REABRIR" }],
        ["POST", `/notas-fiscais/${n.id}/confirmar`, { motivo: "Compra" }], ["POST", `/notas-fiscais/${n.id}/descartar`, { motivo: "Compra" }],
      ] as const;
      for (const [metodo, url, corpo] of rotas) {
        expect((await chamar(metodo, url, tokenFuncionario, corpo)).statusCode, `${metodo} ${url}`).toBe(403);
        expect((await chamar(metodo, url, null, corpo)).statusCode, `${metodo} ${url}`).toBe(401);
      }
      expect((await s.obterNota(n.id)).status).toBe("PENDENTE");
    });

    it("envia, exige motivo, confirma e nunca devolve o XML", async () => {
      const r = await chamar("POST", "/notas-fiscais", tokenDono, { xml: nfeFicticia({ itens: [pneu] }) });
      expect(r.statusCode).toBe(201);
      expect(r.body).not.toMatch(/xmlOriginal|nfeProc/);
      const { id } = r.json<Nota>();
      await chamar("PATCH", `/notas-fiscais/${id}`, tokenDono, { fornecedor: fornecedorNovo });
      expect((await chamar("PATCH", `/notas-fiscais/${id}/itens/1`, tokenDono, { acao: "CRIAR", produto: produtoNovo, fator: 1 })).statusCode).toBe(200);
      expect((await chamar("POST", `/notas-fiscais/${id}/confirmar`, tokenDono, { motivo: "  a " })).statusCode).toBe(400);
      expect((await chamar("POST", `/notas-fiscais/${id}/confirmar`, tokenDono, { motivo: "Compra" })).statusCode).toBe(200);
      const repetida = await chamar("POST", "/notas-fiscais", tokenDono, { xml: nfeFicticia({ itens: [pneu] }) });
      expect(repetida.statusCode).toBe(409);
      expect(repetida.json()).toMatchObject({ erro: { codigo: "NOTA_DUPLICADA", detalhes: { notaId: id } } });
    });

    it("arquivo grande é 413 com mensagem clara; as outras rotas continuam com 1 MB", async () => {
      const mb = (n: number) => "x".repeat(n * 1024 * 1024);
      for (const xml of [mb(3), mb(6)]) {
        const r = await chamar("POST", "/notas-fiscais", tokenDono, { xml });
        expect(r.statusCode).toBe(413);
        expect(r.json()).toMatchObject({ erro: { codigo: "ARQUIVO_GRANDE", mensagem: expect.stringContaining("2048 KB") } });
      }
      expect((await chamar("POST", "/compras/interpretar", tokenDono, { texto: mb(1.5) })).statusCode).toBe(413);
      // Sem permissão, nem o tamanho nem o conteúdo do corpo chegam a ser olhados.
      expect((await chamar("POST", "/notas-fiscais", tokenFuncionario, { xml: mb(6) })).statusCode).toBe(403);
      expect((await chamar("POST", "/notas-fiscais", null, { xml: mb(6) })).statusCode).toBe(401);
      const quebrado = await app.inject({ method: "PATCH", url: "/api/v1/notas-fiscais/nao-e-uuid/itens/1", headers: { "content-type": "application/json" }, payload: "{quebrado" });
      expect(quebrado.statusCode).toBe(401);
    });
  });
});
