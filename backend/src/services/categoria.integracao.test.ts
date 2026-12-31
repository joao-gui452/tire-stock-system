import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Integração com Postgres REAL (banco descartável com as migrations aplicadas).
 * Roda só com TEST_DATABASE_URL definido; caso contrário é pulado.
 */
const temBanco = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!temBanco)("categorias e atributos com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let cat: typeof import("./categoria.service.js");
  let prod: typeof import("./produto.service.js");
  let donoId = "";

  beforeAll(async () => {
    const nomeBanco = new URL(process.env.TEST_DATABASE_URL ?? "postgres://x/x").pathname.slice(1);
    if (!/teste|_f\d+|descartavel/i.test(nomeBanco)) throw new Error(`Recusando TRUNCATE no banco "${nomeBanco}": use um banco de teste`);
    ({ sql } = await import("../lib/db.js"));
    cat = await import("./categoria.service.js");
    prod = await import("./produto.service.js");
    await sql`TRUNCATE auditoria, compra_item, compra, movimento_estoque, venda_item, venda, produto, usuario RESTART IDENTITY CASCADE`;
    await sql`DELETE FROM categoria_atributo WHERE categoria_id IN (SELECT id FROM categoria WHERE nome NOT IN ('Pneu','Pneu remold','Câmara de ar','Bateria','Óleo','Roda','Outros'))`;
    await sql`DELETE FROM categoria WHERE nome NOT IN ('Pneu','Pneu remold','Câmara de ar','Bateria','Óleo','Roda','Outros')`;
    const [u] = await sql<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ('Dono', 'dono@teste.local', 'x', 'DONO') RETURNING id`;
    donoId = u?.id ?? "";
  });
  afterAll(async () => {
    await sql.end();
  });

  const produtoBase = { codigo: null, atributosNa: [], veiculo: null, unidade: "un" as const, fornecedorId: null, custo: 300, precoTabela: 450, estoqueMinimo: 0 };

  it("lista as categorias padrão com atributos", async () => {
    const todas = await cat.listarCategorias();
    expect(todas.map((c) => c.nome)).toEqual(["Pneu", "Pneu remold", "Câmara de ar", "Bateria", "Óleo", "Roda", "Outros"]);
    expect(todas.find((c) => c.nome === "Bateria")?.atributos.map((a) => a.chave)).toEqual(["amperagem", "marca"]);
  });

  it("cria categoria com atributos e produto validado contra ela", async () => {
    const c = await cat.criarCategoria(
      {
        nome: "Filtro", grupo: null, motivo: "Novo tipo de produto",
        atributos: [
          { chave: "aplicacao", rotulo: "Aplicação", tipo: "lista", opcoes: ["Óleo", "Ar"], sufixo: null, obrigatorio: true, cobrar: true },
          { chave: "rosca", rotulo: "Rosca", tipo: "numero", opcoes: null, sufixo: " mm", obrigatorio: false, cobrar: true },
        ],
      },
      donoId,
    );
    expect(c.atributos).toHaveLength(2);
    await expect(cat.criarCategoria({ nome: " filtro ", grupo: null, atributos: [], motivo: "duplicada" }, donoId)).rejects.toMatchObject({ statusHttp: 409 });

    await expect(prod.criarProduto({ ...produtoBase, nome: "Filtro X", categoria: "Filtro", atributos: {} }, donoId)).rejects.toMatchObject({
      mensagem: expect.stringContaining("Aplicação é obrigatório"),
    });
    await expect(prod.criarProduto({ ...produtoBase, nome: "Filtro X", categoria: "Filtro", atributos: { aplicacao: "Gás" } }, donoId)).rejects.toMatchObject({ statusHttp: 422 });
    const p = await prod.criarProduto({ ...produtoBase, nome: "Filtro X", categoria: "filtro", atributos: { aplicacao: "Ar", rosca: 20 } }, donoId);
    expect(p).toMatchObject({ categoria: "Filtro", categoriaId: c.id, atributos: { aplicacao: "Ar", rosca: 20 } });

    await expect(prod.criarProduto({ ...produtoBase, nome: "Y", categoria: "Inexistente", atributos: {} }, donoId)).rejects.toMatchObject({ statusHttp: 422 });
  });

  it("editar preço de produto sem reenviar atributos não exige os obrigatórios", async () => {
    const [p] = await sql<{ id: string }[]>`SELECT id FROM produto WHERE nome = 'Filtro X'`;
    await sql`UPDATE produto SET atributos = '{}' WHERE id = ${p?.id ?? ""}`;
    const atualizado = await prod.atualizarProduto(p?.id ?? "", { precoTabela: 99, motivo: "Reajuste" }, donoId);
    expect(atualizado.precoTabela).toBe(99);
  });

  it("atributo de nome composto sobrevive a salvar, ler, editar e salvar de novo", async () => {
    const texto = (chave: string, obrigatorio: boolean) => ({ chave, rotulo: chave, tipo: "texto" as const, opcoes: null, sufixo: null, obrigatorio, cobrar: true });
    const c = await cat.criarCategoria({ nome: "Filtro composto", grupo: null, motivo: "teste", atributos: [texto("tipo_de_filtro", true), texto("rosca_2", false), texto("cor", false)] }, donoId);
    const gravado = async (id: string) =>
      (await sql<{ chaves: string[] }[]>`SELECT ARRAY(SELECT jsonb_object_keys(atributos) ORDER BY 1) AS chaves FROM produto WHERE id = ${id}`)[0]?.chaves;
    const atributos = { tipo_de_filtro: "Ar", rosca_2: "M20", cor: "Azul" };

    const p = await prod.criarProduto({ ...produtoBase, nome: "Filtro composto A", categoria: c.nome, atributos }, donoId);
    expect(p.atributos).toEqual(atributos);
    expect((await prod.listarProdutos({ categoria: c.nome })).map((x) => x.atributos)).toEqual([atributos]);

    // Mudar só o preço regrava os atributos que foram lidos.
    expect((await prod.atualizarProduto(p.id, { precoTabela: 99, motivo: "Reajuste" }, donoId)).atributos).toEqual(atributos);
    expect(await gravado(p.id)).toEqual(["cor", "rosca_2", "tipo_de_filtro"]);

    // Ler, mudar um atributo e salvar o conjunto inteiro, como a tela faz.
    const lido = await prod.obterProduto(p.id);
    const editado = await prod.atualizarProduto(p.id, { atributos: { ...lido.atributos, cor: "Verde" }, motivo: "Corrigir cor" }, donoId);
    expect(editado.atributos).toEqual({ ...atributos, cor: "Verde" });

    // Atributo oculto continua guardado quando os visíveis são editados.
    await cat.atualizarCategoria(c.id, { atributos: [{ chave: "rosca_2", ativo: false }], motivo: "Ocultar" }, donoId);
    await prod.atualizarProduto(p.id, { atributos: { tipo_de_filtro: "Óleo", cor: "Verde" }, motivo: "Trocar tipo" }, donoId);
    expect((await prod.obterProduto(p.id)).atributos).toEqual({ tipo_de_filtro: "Óleo", rosca_2: "M20", cor: "Verde" });

    const [aud] = await sql<{ antes: { atributos: unknown }; depois: { precoTabela: number; atributos: unknown } }[]>`
      SELECT antes, depois FROM auditoria WHERE entidade = 'produto' AND entidade_id = ${p.id} AND motivo = 'Reajuste'`;
    expect(aud?.antes.atributos).toEqual(atributos);
    expect(aud?.depois).toMatchObject({ precoTabela: 99, atributos });
  });

  it("não apaga categoria com produtos, não permite remover opção em uso e renomear reflete no produto", async () => {
    const [c] = (await cat.listarCategorias()).filter((x) => x.nome === "Filtro");
    if (!c) throw new Error("categoria Filtro ausente");
    const [p] = await sql<{ id: string }[]>`SELECT id FROM produto WHERE nome = 'Filtro X'`;
    await prod.atualizarProduto(p?.id ?? "", { atributos: { aplicacao: "Ar" }, motivo: "Preencher" }, donoId);

    await expect(cat.apagarCategoria(c.id, "tentativa", donoId)).rejects.toMatchObject({ statusHttp: 422 });
    await expect(cat.atualizarCategoria(c.id, { atributos: [{ chave: "aplicacao", opcoes: ["Óleo"] }], motivo: "Tirar opção" }, donoId)).rejects.toMatchObject({ statusHttp: 422 });

    const renomeada = await cat.atualizarCategoria(
      c.id,
      { nome: "Filtros", novosAtributos: [{ chave: "cor", rotulo: "Cor", tipo: "texto", opcoes: null, sufixo: null, obrigatorio: false, cobrar: true }], atributos: [{ chave: "rosca", ativo: false }], motivo: "Ajuste de cadastro" },
      donoId,
    );
    expect(renomeada.atributos.map((a) => [a.chave, a.ativo])).toEqual([["aplicacao", true], ["rosca", false], ["cor", true]]);
    expect((await prod.obterProduto(p?.id ?? "")).categoria).toBe("Filtros");
    await expect(cat.atualizarCategoria(c.id, { novosAtributos: [{ chave: "cor", rotulo: "Cor", tipo: "texto", opcoes: null, sufixo: null, obrigatorio: false, cobrar: true }], motivo: "repetido" }, donoId)).rejects.toMatchObject({ statusHttp: 409 });

    const [aud] = await sql<{ total: number }[]>`SELECT count(*)::int AS total FROM auditoria WHERE entidade = 'categoria'`;
    expect(aud?.total).toBeGreaterThanOrEqual(2);
  });

  it("característica opcional: grava, lê e não combina com preenchimento obrigatório", async () => {
    const c = await cat.criarCategoria({ nome: "Opcionais", grupo: null, motivo: "teste", atributos: [
      { chave: "cor", rotulo: "Cor", tipo: "texto", opcoes: null, sufixo: null, obrigatorio: false, cobrar: false },
      { chave: "peso", rotulo: "Peso", tipo: "numero", opcoes: null, sufixo: null, obrigatorio: true, cobrar: true },
    ] }, donoId);
    expect(c.atributos.map((a) => a.cobrar)).toEqual([false, true]);
    await expect(cat.atualizarCategoria(c.id, { atributos: [{ chave: "peso", cobrar: false }], motivo: "teste" }, donoId)).rejects.toMatchObject({ statusHttp: 422 });
    const depois = await cat.atualizarCategoria(c.id, { atributos: [{ chave: "peso", cobrar: false, obrigatorio: false }, { chave: "cor", cobrar: true }], motivo: "teste" }, donoId);
    expect(depois.atributos.map((a) => a.cobrar)).toEqual([true, false]);
    // Dispensar vale também para o obrigatório.
    await cat.atualizarCategoria(c.id, { atributos: [{ chave: "peso", cobrar: true, obrigatorio: true }], motivo: "teste" }, donoId);
    const p = await prod.criarProduto({ ...produtoBase, nome: "Sem peso", categoria: c.nome, atributos: {}, atributosNa: ["peso"] }, donoId);
    expect(p.atributosNa).toEqual(["peso"]);
    await expect(prod.atualizarProduto(p.id, { atributosNa: [], motivo: "teste" }, donoId)).rejects.toMatchObject({ statusHttp: 422 });
  });

  it("apaga categoria vazia", async () => {
    const c = await cat.criarCategoria({ nome: "Temporária", grupo: null, atributos: [], motivo: "teste" }, donoId);
    await cat.apagarCategoria(c.id, "Criada por engano", donoId);
    expect((await cat.listarCategorias()).some((x) => x.nome === "Temporária")).toBe(false);
  });

  it("rotas: funcionário lista, só o dono altera, produto devolve atributos e medida", async () => {
    const { buildServer } = await import("../server.js");
    const { signAcessoParaTeste } = await import("../assistente/teste-auth.js");
    const app = await buildServer();
    const [f] = await sql<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ('Func', 'func@teste.local', 'x', 'FUNCIONARIO') RETURNING id`;
    const dono = { authorization: `Bearer ${signAcessoParaTeste(donoId, "DONO", "Dono")}` };
    const func = { authorization: `Bearer ${signAcessoParaTeste(f?.id ?? "", "FUNCIONARIO", "Func")}` };

    expect((await app.inject({ method: "GET", url: "/api/v1/categorias", headers: func })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/api/v1/categorias", headers: func, payload: { nome: "Nova", motivo: "teste" } })).statusCode).toBe(403);
    const sem = await app.inject({ method: "POST", url: "/api/v1/categorias", headers: dono, payload: { nome: "Nova" } });
    expect(sem.statusCode).toBe(400);
    const ok = await app.inject({ method: "POST", url: "/api/v1/categorias", headers: dono, payload: { nome: "Nova", motivo: "teste", atributos: [{ chave: "aro", rotulo: "Aro", tipo: "numero" }] } });
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ nome: "Nova", totalProdutos: 0, atributos: [{ chave: "aro", tipo: "numero", obrigatorio: false, ativo: true }] });

    const pneu = await app.inject({ method: "POST", url: "/api/v1/produtos", headers: dono, payload: { nome: "Pneu 1757013", categoria: "Pneu", atributos: { largura: 175, perfil: 70, aro: 13 } } });
    expect(pneu.statusCode).toBe(201);
    expect(pneu.json()).toMatchObject({ categoria: "Pneu", medida: "175/70 R13", atributos: { aro: 13 } });
    const ruim = await app.inject({ method: "POST", url: "/api/v1/produtos", headers: dono, payload: { nome: "Pneu ruim", categoria: "Pneu", atributos: { aro: "treze" } } });
    expect(ruim.statusCode).toBe(422);
    expect(ruim.json()).toMatchObject({ erro: { mensagem: "Aro deve ser um número" } });
    await app.close();
  });
});
