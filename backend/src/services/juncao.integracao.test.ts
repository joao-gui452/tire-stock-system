import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ComprarResposta, DescontosResposta, JuncaoProduto, MargemResposta, Nota, Papel, Produto, ResumoResposta } from "@borracharia/shared";
import { signAcessoParaTeste } from "../assistente/teste-auth.js";
import { comDvGtin, nfeFicticia, type ItemFicticio } from "../nota-fiscal/teste-nfe.js";
import { limparBanco, ORIGEM, temBanco } from "../teste-banco.js";

describe.skipIf(!temBanco)("juntar cadastros repetidos com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  const token = { DONO: "", FUNCIONARIO: "" };
  let fornecedorId = "";

  let ip = 0;
  const pedir = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object, papel: Papel = "DONO") =>
    app.inject({ method, url: `/api/v1${url}`, remoteAddress: `10.5.${ip >> 8}.${ip++ & 255}`, headers: { origin: ORIGEM, authorization: `Bearer ${token[papel]}` }, ...(payload ? { payload } : {}) });
  const ok = async <T>(method: "GET" | "POST" | "PATCH", url: string, payload?: object): Promise<T> => {
    const r = await pedir(method, url, payload);
    expect(r.statusCode, `${method} ${url}: ${r.body}`).toBeLessThan(300);
    return r.json<T>();
  };
  const ler = (id: string) => ok<Produto>("GET", `/produtos/${id}`);
  const juncao = (id: string) => ok<JuncaoProduto>("GET", `/produtos/${id}/juncao`);

  /** `estoque` pode ser negativo, como o herdado da planilha. */
  async function criar(nome: string, estoque: number, extra: object = {}): Promise<Produto> {
    const p = await ok<Produto>("POST", "/produtos", { nome, categoria: "Outros", ...extra });
    if (estoque !== 0) await sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, motivo) VALUES (${p.id}, 'AJUSTE', ${estoque}, 'Contagem inicial')`;
    return ler(p.id);
  }
  const vender = (p: Produto, quantidade: number, precoUnitario = p.precoTabela ?? 0) =>
    ok<{ id: string; numero: number }>("POST", "/vendas", { itens: [{ produtoId: p.id, quantidade, precoUnitario, motivoPreco: "Desconto teste" }] });

  async function pedidoDeJuntar(fica: string, sai: string, quantidadeContada: number, extra: object = {}): Promise<object> {
    return { saiId: sai, fator: 1, quantidadeContada, estoqueVisto: { fica: (await ler(fica)).saldo, sai: (await ler(sai)).saldo }, motivo: "Mesmo produto", ...extra };
  }
  const juntar = async (fica: string, sai: string, contada: number, extra: object = {}) => pedir("POST", `/produtos/${fica}/juntar`, await pedidoDeJuntar(fica, sai, contada, extra));
  async function juntarOk(fica: string, sai: string, contada: number, extra: object = {}): Promise<Produto> {
    const r = await juntar(fica, sai, contada, extra);
    expect(r.statusCode, r.body).toBe(200);
    return r.json<Produto>();
  }
  async function desfazer(sai: string, contada: { fica: number; sai: number }) {
    const { destino } = await juncao(sai);
    return pedir("POST", `/produtos/${sai}/desfazer-juncao`, { contada, estoqueVisto: destino?.saldo ?? 0, motivo: "Eram diferentes" });
  }
  const mensagem = (r: { json: () => { erro: { mensagem: string } } }): string => r.json().erro.mensagem;

  /** Todo dinheiro que as telas mostram, sem a separação por produto. */
  async function dinheiro() {
    const [resumo, margem, descontos] = await Promise.all([
      ok<ResumoResposta>("GET", "/analises/resumo"), ok<MargemResposta>("GET", "/analises/margem"), ok<DescontosResposta>("GET", "/analises/descontos"),
    ]);
    const { itensVendidos: _itens, ...valores } = resumo;
    const { unidades: _unidades, ...geral } = margem.geral;
    const [custo] = await sql<{ total: number }[]>`SELECT round(SUM(custo * quantidade), 2) AS total FROM venda_linha`;
    return { valores, geral, categorias: margem.porCategoria.map(({ unidades: _u, ...c }) => c), descontos: descontos.totalDesconto, custo: custo?.total };
  }

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    app = await (await import("../server.js")).buildServer();
  });
  beforeEach(async () => {
    await limparBanco();
    for (const papel of ["DONO", "FUNCIONARIO"] as const) {
      const [u] = await sql<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES (${papel}, ${`${papel.toLowerCase()}@teste.local`}, 'x', ${papel}) RETURNING id`;
      token[papel] = signAcessoParaTeste(u?.id ?? "", papel, papel);
    }
    fornecedorId = (await ok<{ id: string }>("POST", "/fornecedores", { nome: "Fornecedor Exemplo" })).id;
  });
  afterAll(async () => {
    await limparBanco();
    await app.close();
    await sql.end({ timeout: 2 });
  });

  it("zera o que sai, leva o que fica à quantidade contada, só com AJUSTE e motivo, e audita os dois", async () => {
    const fica = await criar("Pneu X", 5, { precoTabela: 100, custo: 60 });
    const sai = await criar("Pneu X importado", 3, { precoTabela: 90, custo: 50 });
    const antes = await sql`SELECT * FROM movimento_estoque ORDER BY id`;

    const p = await juntarOk(fica.id, sai.id, 6, { precoTabela: 95.5 });
    expect(p).toMatchObject({ id: fica.id, nome: "Pneu X", saldo: 6, precoTabela: 95.5, custo: 60, ativo: true });
    expect(await ler(sai.id)).toMatchObject({ nome: "Pneu X importado (juntado)", saldo: 0, ativo: false, custo: 50 });

    const depois = await sql<{ produtoId: string; tipo: string; quantidade: number; motivo: string }[]>`SELECT * FROM movimento_estoque ORDER BY id`;
    expect(depois.slice(0, antes.length)).toEqual([...antes]);
    expect(depois.slice(antes.length).map((m) => [m.produtoId, m.tipo, m.quantidade, m.motivo])).toEqual([
      [sai.id, "AJUSTE", -3, 'Juntado a "Pneu X": Mesmo produto'],
      [fica.id, "AJUSTE", 1, 'Contagem ao juntar "Pneu X importado": Mesmo produto'],
    ]);
    const log = await sql<{ entidadeId: string; acao: string; motivo: string }[]>`SELECT entidade_id, acao, motivo FROM auditoria WHERE acao LIKE '%JUN%' ORDER BY id`;
    expect(log.map((a) => [a.entidadeId, a.acao, a.motivo])).toEqual([[sai.id, "JUNTAR", "Mesmo produto"], [fica.id, "RECEBER_JUNCAO", "Mesmo produto"]]);

    expect(await juncao(sai.id)).toMatchObject({ destino: { id: fica.id, nome: "Pneu X", fator: 1, nomeOriginal: "Pneu X importado", saldo: 6 }, recebidos: [] });
    expect(await juncao(fica.id)).toMatchObject({ destino: null, recebidos: [{ id: sai.id, fator: 1 }] });
  });

  it("some da lista de produtos, da venda e da entrada, e não pode mais ser alterado", async () => {
    const fica = await criar("Bateria X", 5, { precoTabela: 100 });
    const sai = await criar("Bateria Y", 3, { precoTabela: 100 });
    await juntarOk(fica.id, sai.id, 8);
    expect((await ok<Produto[]>("GET", "/produtos")).map((p) => p.id)).toEqual([fica.id]);
    const previa = await ok<{ linhas: { melhor: { produtoId: string } | null; alternativas: { produtoId: string }[] }[] }>("POST", "/compras/interpretar", { texto: "2x Bateria Y" });
    expect(JSON.stringify(previa)).not.toContain(sai.id);
    expect((await pedir("POST", "/vendas", { itens: [{ produtoId: sai.id, quantidade: 1, precoUnitario: 100 }] })).statusCode).toBe(422);
    expect((await pedir("POST", "/estoque/movimentos", { motivo: "Entrada", itens: [{ produtoId: sai.id, tipo: "COMPRA", quantidade: 1 }] })).statusCode).toBe(422);
    const editar = await pedir("PATCH", `/produtos/${sai.id}`, { custo: 1, motivo: "Mudar custo" });
    expect([editar.statusCode, mensagem(editar)]).toEqual([422, expect.stringContaining('foi juntado a "Bateria X"')]);
    expect((await pedir("PATCH", "/produtos/lote", { motivo: "Mudar", itens: [{ id: sai.id, custo: { de: null, para: 1 } }] })).statusCode).toBe(422);
  });

  it("faturamento, custo, lucro e descontos ficam idênticos ao juntar com fator e ao desfazer", async () => {
    const garrafa = await criar("Óleo 1 L", 50, { precoTabela: 39.9, custo: 21.37, categoria: "Óleo", fornecedorId });
    // Valores que não dividem exato por 12.
    const caixa = await criar("Óleo caixa", 20, { precoTabela: 410.01, custo: 250.03, categoria: "Óleo" });
    const semCusto = await criar("Óleo sem custo", 9, { precoTabela: 77.77, categoria: "Óleo" });
    await vender(garrafa, 7);
    await vender(garrafa, 3, 35.55);
    for (const [q, preco] of [[1, 410.01], [2, 399.99], [5, 401.07], [1, 415.03]] as const) await vender(caixa, q, preco);
    await vender(semCusto, 4, 70.01);
    // Histórico da planilha: sem preço de tabela e com o custo atual do cadastro.
    for (const [p, q, preco] of [[caixa, -3, 388.88], [garrafa, -11, 33.33], [semCusto, -2, null]] as const) {
      await sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo, origem, criado_em) VALUES (${p.id}, 'VENDA', ${q}, ${preco}, 'Planilha', 'planilha', now() - interval '20 days')`;
    }
    const antes = await dinheiro();
    expect(antes.valores.faturamento).toBeGreaterThan(5000);
    const porProduto = async () => (await ok<MargemResposta>("GET", "/analises/margem")).porProduto;
    const antesPorProduto = await porProduto();
    const soma = (ids: string[]) => Math.round(antesPorProduto.filter((l) => ids.includes(l.produtoId)).reduce((s, l) => s + l.receita, 0) * 100) / 100;

    await juntarOk(garrafa.id, caixa.id, 100, { fator: 12, precoTabela: 41 });
    expect(await dinheiro()).toEqual(antes);
    await juntarOk(garrafa.id, semCusto.id, 120, { fator: 7 });
    expect(await dinheiro()).toEqual(antes);
    expect(await porProduto()).toEqual([expect.objectContaining({ produtoId: garrafa.id, unidades: 21 + (9 + 3) * 12 + (4 + 2) * 7, receita: soma([garrafa.id, caixa.id, semCusto.id]) })]);

    // A demanda usa as vendas dos três.
    await pedir("PATCH", `/produtos/${garrafa.id}`, { estoqueMinimo: 9999, motivo: "Forçar sugestão" });
    const { itens } = await ok<ComprarResposta>("GET", "/analises/comprar");
    expect(itens.map((i) => i.produtoId)).toEqual([garrafa.id]);
    const [u] = await sql<{ n: number }[]>`SELECT SUM(quantidade)::int AS n FROM venda_linha WHERE produto_id = ${garrafa.id}`;
    expect(u?.n).toBe(207);

    expect((await desfazer(caixa.id, { fica: 60, sai: 3 })).statusCode).toBe(200);
    expect(await dinheiro()).toEqual(antes);
    expect((await desfazer(semCusto.id, { fica: 40, sai: 2 })).statusCode).toBe(200);
    expect(await dinheiro()).toEqual(antes);
    expect(await porProduto()).toEqual(antesPorProduto);
  });

  it.each([[-4, 2, 7], [-4, -1, 0], [0, 0, 0], [0, 0, 5], [6, -3, 3]])("funciona com estoque %i no que sai e %i no que fica, contando %i", async (sai, fica, contada) => {
    const a = await criar("Produto fica", fica);
    const b = await criar("Produto sai", sai);
    expect((await juntarOk(a.id, b.id, contada)).saldo).toBe(contada);
    expect((await ler(b.id)).saldo).toBe(0);
    const r = await desfazer(b.id, { fica: 1, sai: 2 });
    expect(r.statusCode, r.body).toBe(200);
    expect([(await ler(a.id)).saldo, (await ler(b.id)).saldo]).toEqual([1, 2]);
  });

  it("recusa pedido inválido sem gravar nada", async () => {
    const a = await criar("Produto A", 5);
    const b = await criar("Produto B", 3);
    const inativo = await criar("Produto C", 0);
    await pedir("DELETE", `/produtos/${inativo.id}`, { motivo: "Não vende mais" });
    const contar = async () => (await sql<{ n: number }[]>`SELECT (SELECT count(*) FROM movimento_estoque)::int + (SELECT count(*) FROM auditoria)::int AS n`)[0]?.n;
    const antes = await contar();
    const base = await pedidoDeJuntar(a.id, b.id, 8);
    const status = async (corpo: object, alvo = a.id, papel: Papel = "DONO") => (await pedir("POST", `/produtos/${alvo}/juntar`, corpo, papel)).statusCode;
    const { quantidadeContada: _q, ...semContagem } = base as { quantidadeContada: number };
    expect(await status(semContagem)).toBe(400); // a soma nunca é presumida
    for (const ruim of [{ motivo: "ab" }, { fator: 0 }, { fator: 1.5 }, { fator: 1001 }, { quantidadeContada: -1 }, { quantidadeContada: 2.5 }]) expect(await status({ ...base, ...ruim })).toBe(400);
    expect(await status(base, a.id, "FUNCIONARIO")).toBe(403);
    expect(await status({ ...base, saiId: a.id })).toBe(422);
    expect(await status({ ...base, saiId: inativo.id })).toBe(422);
    expect(await status(base, inativo.id)).toBe(422);
    expect(await status(base, "00000000-0000-4000-8000-000000000000")).toBe(404);
    expect(await status({ ...base, estoqueVisto: { fica: 5, sai: 4 } })).toBe(409);
    expect((await pedir("POST", `/produtos/${b.id}/desfazer-juncao`, { contada: { fica: 1, sai: 1 }, estoqueVisto: 5, motivo: "Desfazer" })).statusCode).toBe(409);
    expect(await contar()).toBe(antes);
    expect((await ler(b.id)).ativo).toBe(true);
  });

  it("código e código de barras passam só com destino vazio e fator 1, e voltam ao desfazer", async () => {
    const ean = comDvGtin("789000000001");
    const novo = async (n: number) => {
      const fica = await criar(`Fica ${n}`, 1);
      const sai = await criar(`Sai ${n}`, 1, { codigo: `COD${n}` });
      return { fica, sai };
    };
    const lerEan = async (id: string) => (await sql<{ ean: string | null }[]>`SELECT ean FROM produto WHERE id = ${id}`)[0]?.ean;

    const um = await novo(1);
    await sql`UPDATE produto SET ean = ${ean} WHERE id = ${um.sai.id}`;
    expect((await juntarOk(um.fica.id, um.sai.id, 2)).codigo).toBe("COD1");
    expect([(await ler(um.sai.id)).codigo, await lerEan(um.fica.id), await lerEan(um.sai.id)]).toEqual([null, ean, null]);
    expect((await desfazer(um.sai.id, { fica: 1, sai: 1 })).json()).toEqual({ avisos: [] });
    expect([(await ler(um.fica.id)).codigo, (await ler(um.sai.id)).codigo, await lerEan(um.fica.id), await lerEan(um.sai.id)]).toEqual([null, "COD1", null, ean]);

    const caixa = await novo(2);
    expect((await juntarOk(caixa.fica.id, caixa.sai.id, 2, { fator: 12 })).codigo).toBeNull();
    expect((await ler(caixa.sai.id)).codigo).toBe("COD2");

    // O código foi parar em outro produto depois da junção: não volta, e a pessoa é avisada.
    const tres = await novo(3);
    await juntarOk(tres.fica.id, tres.sai.id, 2);
    await ok("PATCH", `/produtos/${tres.fica.id}`, { codigo: null, motivo: "Tirar código" });
    await criar("Dono do código", 0, { codigo: "COD3" });
    expect((await desfazer(tres.sai.id, { fica: 1, sai: 1 })).json().avisos).toEqual([expect.stringContaining('está em "Dono do código"')]);
  });

  it("os códigos do fornecedor passam com o fator multiplicado e voltam como eram, menos o que mudou", async () => {
    const fica = await criar("Garrafa", 10);
    const sai = await criar("Caixa", 2);
    for (const [codigo, fator] of [["CX-1", 1], ["PL-1", 40]] as const) {
      await sql`INSERT INTO produto_fornecedor_apelido (fornecedor_id, codigo_fornecedor, produto_id, fator_conversao, unidade, descricao) VALUES (${fornecedorId}, ${codigo}, ${sai.id}, ${fator}, 'CX', 'Caixa')`;
    }
    const apelidos = async () => (await sql<{ codigo: string; produtoId: string; fator: number }[]>`SELECT codigo_fornecedor AS codigo, produto_id, fator_conversao AS fator FROM produto_fornecedor_apelido ORDER BY codigo_fornecedor`).map((a) => [a.codigo, a.produtoId, a.fator]);
    await juntarOk(fica.id, sai.id, 34, { fator: 12 });
    expect(await apelidos()).toEqual([["CX-1", fica.id, 12], ["PL-1", fica.id, 480]]);
    await sql`UPDATE produto_fornecedor_apelido SET fator_conversao = 500 WHERE codigo_fornecedor = 'PL-1'`;
    expect((await desfazer(sai.id, { fica: 10, sai: 2 })).json().avisos).toEqual([expect.stringContaining("1 código(s) de fornecedor")]);
    expect(await apelidos()).toEqual([["CX-1", sai.id, 1], ["PL-1", fica.id, 500]]);
  });

  it("nota em revisão com o que sai: recusa e diz qual é a nota; descartada, junta", async () => {
    const fica = await criar("Pneu 175/70 R13 Fica", 1);
    const sai = await criar("Pneu 175/70 R13 Sai", 1);
    const item: ItemFicticio = { cProd: "PN-1", xProd: "PNEU 175/70R13", qCom: "4.0000", vProd: "800.00" };
    const nota = await ok<Nota>("POST", "/notas-fiscais", { xml: nfeFicticia({ numero: 777, itens: [item] }) });
    await ok("PATCH", `/notas-fiscais/${nota.id}/itens/1`, { acao: "VINCULAR", produtoId: sai.id, fator: 1 });
    const r = await juntar(fica.id, sai.id, 2);
    expect([r.statusCode, mensagem(r)]).toEqual([409, expect.stringContaining("nº 777 (Pneus Exemplo Distribuidora Ltda)")]);
    await ok("POST", `/notas-fiscais/${nota.id}/descartar`, { motivo: "Nota errada" });
    await juntarOk(fica.id, sai.id, 2);
  });

  it("cadeia: quem já tinha sido juntado segue para o novo destino, e desfazer devolve", async () => {
    const [a, b, c] = [await criar("Produto A", 1, { precoTabela: 240 }), await criar("Produto B", 1, { precoTabela: 20 }), await criar("Produto C", 1, { precoTabela: 10 })];
    await vender(a, 1);
    await juntarOk(b.id, a.id, 12, { fator: 12 });
    const denovo = await juntar(c.id, a.id, 1);
    expect([denovo.statusCode, mensagem(denovo)]).toEqual([409, expect.stringContaining('já foi juntado a "Produto B"')]);
    await juntarOk(c.id, b.id, 24, { fator: 2 });
    const paraB = await juntar(b.id, c.id, 1);
    expect([paraB.statusCode, mensagem(paraB)]).toEqual([409, expect.stringContaining('já foi juntado a "Produto C"')]);

    const vendida = async () => sql`SELECT produto_id, quantidade FROM venda_linha`;
    expect((await juncao(a.id)).destino).toMatchObject({ id: c.id, fator: 24 });
    expect(await vendida()).toEqual([{ produtoId: c.id, quantidade: 24 }]);
    const d = await criar("Produto D", 0);
    expect((await juntar(d.id, c.id, 1, { fator: 100 })).statusCode).toBe(422); // 24 x 100 passa do teto

    expect((await desfazer(b.id, { fica: 0, sai: 12 })).statusCode).toBe(200);
    expect((await juncao(a.id)).destino).toMatchObject({ id: b.id, fator: 12 });
    expect(await vendida()).toEqual([{ produtoId: b.id, quantidade: 12 }]);
    expect((await desfazer(a.id, { fica: 0, sai: 1 })).statusCode).toBe(200);
    expect(await vendida()).toEqual([{ produtoId: a.id, quantidade: 1 }]);
    expect(await ler(a.id)).toMatchObject({ nome: "Produto A", ativo: true, saldo: 1 });
  });

  it("cadeia: o que foi desfeito e juntado de novo à parte não é arrastado ao desfazer o outro", async () => {
    const [a, b, c] = [await criar("Produto A", 1), await criar("Produto B", 1), await criar("Produto C", 1)];
    await juntarOk(b.id, a.id, 2);
    await juntarOk(c.id, b.id, 3);
    expect((await desfazer(a.id, { fica: 2, sai: 1 })).statusCode).toBe(200);
    await juntarOk(c.id, a.id, 3, { fator: 5 });
    expect((await desfazer(b.id, { fica: 2, sai: 1 })).statusCode).toBe(200);
    expect((await juncao(a.id)).destino).toMatchObject({ id: c.id, fator: 5 });
  });

  it("cancelar venda antiga devolve ao que ficou, com o fator, e a venda não muda de valor", async () => {
    const garrafa = await criar("Garrafa", 10, { precoTabela: 30 });
    const caixa = await criar("Caixa", 5, { precoTabela: 300 });
    const v = await vender(caixa, 2);
    await juntarOk(garrafa.id, caixa.id, 46, { fator: 12 });
    const cancelada = await ok<{ status: string; total: number }>("POST", `/vendas/${v.id}/cancelar`, { motivo: "Cliente devolveu" });
    expect(cancelada).toMatchObject({ status: "CANCELADA", total: 600 });
    expect([(await ler(garrafa.id)).saldo, (await ler(caixa.id)).saldo]).toEqual([46 + 24, 0]);
    expect((await juncao(garrafa.id)).ultimaVendaEm).toBeNull();
  });

  it("nome: cabe no limite, não colide com outro juntado e só volta se estiver livre", async () => {
    const longo = "N".repeat(120);
    const fica = await criar("Fica", 0);
    const sai = await criar(longo, 0);
    await juntarOk(fica.id, sai.id, 0);
    expect((await ler(sai.id)).nome).toBe(`${"N".repeat(110)} (juntado)`);
    const outro = await criar(longo, 0); // o nome antigo ficou livre
    const ocupado = await desfazer(sai.id, { fica: 0, sai: 0 });
    expect([ocupado.statusCode, mensagem(ocupado)]).toEqual([409, expect.stringContaining("Mude o nome dele")]);
    await juntarOk(fica.id, outro.id, 0);
    expect((await ler(outro.id)).nome).toBe(`${"N".repeat(108)} (juntado 2)`);
    expect((await desfazer(sai.id, { fica: 0, sai: 0 })).statusCode).toBe(200);
    expect((await ler(sai.id)).nome).toBe(longo);
  });

  it("preço volta ao desfazer, a não ser que tenha mudado depois", async () => {
    const fica = await criar("Fica", 0, { precoTabela: 10 });
    const sai = await criar("Sai", 0, { precoTabela: 12 });
    await juntarOk(fica.id, sai.id, 0, { precoTabela: 12 });
    await desfazer(sai.id, { fica: 0, sai: 0 });
    expect((await ler(fica.id)).precoTabela).toBe(10);
    await juntarOk(fica.id, sai.id, 0, { precoTabela: 12 });
    await ok("PATCH", `/produtos/${fica.id}`, { precoTabela: 15, motivo: "Aumento" });
    expect((await desfazer(sai.id, { fica: 0, sai: 0 })).json().avisos).toHaveLength(1);
    expect((await ler(fica.id)).precoTabela).toBe(15);
  });

  it("juntar e vender ao mesmo tempo: nunca os dois sobre o mesmo estoque, e nada trava", async () => {
    let [juntou, vendeu] = [0, 0];
    for (let n = 0; n < 15; n++) {
      const fica = await criar(`Fica ${n}`, 5, { precoTabela: 10 });
      const sai = await criar(`Sai ${n}`, 5, { precoTabela: 10 });
      const pedido = await pedidoDeJuntar(fica.id, sai.id, 10);
      const venda = { itens: [sai, fica].map((p) => ({ produtoId: p.id, quantidade: 2, precoUnitario: 10 })) };
      const [j, v] = n % 2 === 0
        ? await Promise.all([pedir("POST", `/produtos/${fica.id}/juntar`, pedido), pedir("POST", "/vendas", venda)])
        : (await Promise.all([pedir("POST", "/vendas", venda), pedir("POST", `/produtos/${fica.id}/juntar`, pedido)])).reverse();
      const estoques = [(await ler(fica.id)).saldo, (await ler(sai.id)).saldo];
      // Quem chega depois é recusado: a contagem não vale mais, ou o produto saiu de linha.
      if (j?.statusCode === 200) { juntou++; expect([v?.statusCode, estoques]).toEqual([422, [10, 0]]); }
      else { vendeu++; expect([j?.statusCode, v?.statusCode, estoques]).toEqual([409, 201, [3, 3]]); }
    }
    expect(juntou + vendeu).toBe(15);
  });

  it("juntar e cancelar ao mesmo tempo: a devolução nunca cai no cadastro que saiu", async () => {
    for (let n = 0; n < 12; n++) {
      const fica = await criar(`Fica ${n}`, 5, { precoTabela: 10 });
      const sai = await criar(`Sai ${n}`, 5, { precoTabela: 10 });
      const v = await vender(sai, 2);
      const pedido = await pedidoDeJuntar(fica.id, sai.id, 8);
      const [j, c] = await Promise.all([pedir("POST", `/produtos/${fica.id}/juntar`, pedido), pedir("POST", `/vendas/${v.id}/cancelar`, { motivo: "Devolvida" })]);
      expect([200, 409]).toContain(j.statusCode);
      expect([200, 409]).toContain(c.statusCode);
      const saldoSai = (await ler(sai.id)).saldo;
      if (j.statusCode === 200) expect([saldoSai, (await ler(fica.id)).saldo]).toEqual([0, c.statusCode === 200 ? 10 : 8]);
      else expect([c.statusCode, saldoSai]).toEqual([200, 5]);
    }
  });

  it("A em B e B em A ao mesmo tempo, e dois pedidos iguais: só um vale", async () => {
    for (let n = 0; n < 8; n++) {
      const a = await criar(`A ${n}`, 1);
      const b = await criar(`B ${n}`, 1);
      const [ab, ba] = [await pedidoDeJuntar(a.id, b.id, 2), await pedidoDeJuntar(b.id, a.id, 2)];
      const rs = await Promise.all([pedir("POST", `/produtos/${a.id}/juntar`, ab), pedir("POST", `/produtos/${b.id}/juntar`, ba), pedir("POST", `/produtos/${a.id}/juntar`, ab)]);
      expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
    }
  });
});
