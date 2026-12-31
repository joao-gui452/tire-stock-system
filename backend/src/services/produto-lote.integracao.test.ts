import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LOTE_PRODUTOS_MAX, type Papel, type Produto } from "@borracharia/shared";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

describe.skipIf(!temBanco)("alteração de produtos em lote com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  const token = { DONO: "", FUNCIONARIO: "" };
  let pneu: Produto;
  let camara: Produto;

  const pedir = (papel: Papel, method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
    app.inject({ method, url: `/api/v1${url}`, headers: { origin: ORIGEM, authorization: `Bearer ${token[papel]}` }, ...(payload ? { payload } : {}) });
  const lote = (itens: object[], motivo = "Completar cadastro", papel: Papel = "DONO") => pedir(papel, "PATCH", "/produtos/lote", { motivo, itens });
  const ler = async (id: string) => (await pedir("DONO", "GET", `/produtos/${id}`)).json<Produto>();
  const criar = async (dados: object) => (await pedir("DONO", "POST", "/produtos", dados)).json<Produto>();
  const auditorias = () => sql<{ entidadeId: string; motivo: string; antes: Produto; depois: Produto }[]>`SELECT entidade_id, motivo, antes, depois FROM auditoria WHERE acao = 'ALTERAR' ORDER BY id`;

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    app = await (await import("../server.js")).buildServer();
  });
  beforeEach(async () => {
    await limparBanco();
    for (const [papel, email] of [["DONO", "dono@teste.local"], ["FUNCIONARIO", "func@teste.local"]] as const) {
      await criarUsuario(email, papel);
      token[papel] = (await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email, senha: SENHA_TESTE }, headers: { origin: ORIGEM }, remoteAddress: `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` })).json().accessToken;
    }
    pneu = await criar({ nome: "Pneu 175/70 R13 Teste", categoria: "Pneu", atributos: { largura: 175, aro: 13 } });
    camara = await criar({ nome: "Câmara Teste", categoria: "Câmara de ar", custo: 10, precoTabela: 20 });
  });
  afterAll(async () => {
    await limparBanco();
    await sql`DELETE FROM categoria_atributo WHERE categoria_id IN (SELECT id FROM categoria WHERE nome = 'Filtro lote')`;
    await sql`DELETE FROM categoria WHERE nome = 'Filtro lote'`;
    await app.close();
    await sql.end({ timeout: 2 });
  });

  it("grava vários produtos com um motivo, mescla os atributos e audita cada produto", async () => {
    const r = await lote([
      { id: pneu.id, custo: { de: null, para: 199.9 }, estoqueMinimo: { de: 0, para: 4 }, atributos: { perfil: { de: null, para: 70 } } },
      { id: camara.id, atributos: { aplicacao: { de: null, para: "Moto" } } },
    ]);
    expect([r.statusCode, r.json()]).toEqual([200, { atualizados: 2 }]);
    expect(await ler(pneu.id)).toMatchObject({ custo: 199.9, precoTabela: null, estoqueMinimo: 4, atributos: { largura: 175, perfil: 70, aro: 13 }, medida: "175/70 R13", nome: pneu.nome });
    expect(await ler(camara.id)).toMatchObject({ custo: 10, precoTabela: 20, atributos: { aplicacao: "Moto" } });
    const log = await auditorias();
    expect(log.map((a) => [a.entidadeId, a.motivo])).toEqual([[pneu.id, "Completar cadastro"], [camara.id, "Completar cadastro"]]);
    expect([log[0]?.antes.custo, log[0]?.depois.custo]).toEqual([null, 199.9]);
  });

  it("completa um atributo obrigatório por vez, limpa o opcional e não deixa limpar o obrigatório", async () => {
    await sql`INSERT INTO categoria (nome, ordem) VALUES ('Filtro lote', 99) ON CONFLICT DO NOTHING`;
    const [c] = await sql<{ id: string }[]>`SELECT id FROM categoria WHERE nome = 'Filtro lote'`;
    if (!c) throw new Error("categoria de teste não criada");
    await sql`INSERT INTO categoria_atributo (categoria_id, chave, rotulo, tipo, obrigatorio, ordem, ativo)
              VALUES (${c.id}, 'rosca', 'Rosca', 'numero', true, 1, true), (${c.id}, 'altura', 'Altura', 'numero', true, 2, true), (${c.id}, 'antigo', 'Antigo', 'texto', false, 3, false) ON CONFLICT DO NOTHING`;
    const [p] = await sql<{ id: string }[]>`INSERT INTO produto (nome, categoria, atributos) VALUES ('Filtro X', 'Filtro lote', '{"antigo":"guardado"}') RETURNING id`;
    if (!p) throw new Error("produto de teste não criado");
    expect((await lote([{ id: p.id, atributos: { rosca: { de: null, para: 20 } } }])).statusCode).toBe(200);
    expect((await ler(p.id)).atributos).toEqual({ antigo: "guardado", rosca: 20 });
    const limpar = await lote([{ id: p.id, atributos: { rosca: { de: 20, para: null } } }]);
    expect([limpar.statusCode, limpar.json().erro.detalhes.invalidos]).toEqual([422, [{ id: p.id, campo: "attr:rosca", mensagem: 'Rosca é obrigatório para a categoria "Filtro lote"' }]]);
    expect((await lote([{ id: p.id, atributos: { antigo: { de: "guardado", para: "x" } } }])).statusCode).toBe(422);
    expect((await lote([{ id: pneu.id, atributos: { aro: { de: 13, para: null } } }])).statusCode).toBe(200);
    expect((await ler(pneu.id)).atributos).toEqual({ largura: 175 });
  });

  it("não se aplica: marca, desfaz e preenche, com motivo e auditoria", async () => {
    const NA = { naoSeAplica: true };
    const perfil = (de: unknown, para: unknown) => lote([{ id: pneu.id, atributos: { perfil: { de, para } } }], "185 R14 não tem perfil");
    expect((await perfil(null, NA)).statusCode).toBe(200);
    expect(await ler(pneu.id)).toMatchObject({ atributos: { largura: 175, aro: 13 }, atributosNa: ["perfil"], medida: "175 R13" });
    const [log] = await auditorias();
    expect([log?.motivo, log?.antes.atributosNa, log?.depois.atributosNa]).toEqual(["185 R14 não tem perfil", [], ["perfil"]]);

    // Já estava marcado: nada muda. Quem ainda via vazio e quer preencher recebe o conflito.
    expect((await perfil(null, NA)).json()).toEqual({ atualizados: 0 });
    const conflito = await perfil(null, 70);
    expect([conflito.statusCode, conflito.json().erro.detalhes.conflitos[0].atual]).toEqual([409, NA]);

    expect((await perfil(NA, 70)).statusCode).toBe(200);
    expect(await ler(pneu.id)).toMatchObject({ atributos: { perfil: 70 }, atributosNa: [] });
    expect((await perfil(70, NA)).statusCode).toBe(200);
    expect((await ler(pneu.id)).atributos).toEqual({ largura: 175, aro: 13 });
    expect((await perfil(NA, null)).statusCode).toBe(200);
    expect((await ler(pneu.id)).atributosNa).toEqual([]);

    const outra = await lote([{ id: pneu.id, atributos: { amperagem: { de: null, para: NA } } }]);
    expect([outra.statusCode, outra.json().erro.detalhes.invalidos[0].campo]).toEqual([422, "attr:amperagem"]);
    expect((await lote([{ id: pneu.id, custo: { de: null, para: NA } }])).statusCode).toBe(400);
  });

  it("não se aplica na edição do produto: valor tira a marca e trocar de categoria limpa as que não existem mais", async () => {
    const editar = (dados: object) => pedir("DONO", "PATCH", `/produtos/${pneu.id}`, { motivo: "Conferência", ...dados });
    expect((await editar({ atributosNa: ["perfil"] })).json()).toMatchObject({ atributos: { largura: 175, aro: 13 }, atributosNa: ["perfil"] });
    expect((await editar({ precoTabela: 10 })).json().atributosNa).toEqual(["perfil"]);
    expect((await editar({ atributosNa: ["cor"] })).statusCode).toBe(422);
    expect((await editar({ atributosNa: ["aro"] })).statusCode).toBe(422);
    expect((await pedir("DONO", "PATCH", `/produtos/${pneu.id}`, { atributosNa: [] })).statusCode).toBe(400);
    expect((await pedir("FUNCIONARIO", "PATCH", `/produtos/${pneu.id}`, { atributosNa: [], motivo: "Conferência" })).statusCode).toBe(403);

    expect((await editar({ categoria: "Pneu remold", atributos: { largura: 175, aro: 13 } })).json().atributosNa).toEqual(["perfil"]);
    expect((await editar({ atributos: { largura: 175, aro: 13, perfil: 70 } })).json()).toMatchObject({ atributos: { perfil: 70 }, atributosNa: [] });
    await editar({ atributos: { largura: 175 }, atributosNa: ["perfil", "aro"] });
    expect((await editar({ categoria: "Câmara de ar", atributos: {} })).json()).toMatchObject({ atributos: {}, atributosNa: ["aro"] });
  });

  it("marca que a versão antiga do sistema deixou para trás não aparece", async () => {
    await sql`UPDATE produto SET atributos_na = '{perfil,aro,amperagem}' WHERE id = ${pneu.id}`; // aro tem valor; amperagem é de outra categoria
    expect((await ler(pneu.id)).atributosNa).toEqual(["perfil"]);
    await sql`UPDATE produto SET categoria = 'Bateria', categoria_id = (SELECT id FROM categoria WHERE nome = 'Bateria'), atributos = '{}' WHERE id = ${pneu.id}`;
    expect((await ler(pneu.id)).atributosNa).toEqual(["amperagem"]);
  });

  it("campo mudado por outra pessoa: devolve o conflito e não grava nada do lote", async () => {
    await pedir("DONO", "PATCH", `/produtos/${pneu.id}`, { precoTabela: 300, atributos: { largura: 185, aro: 13 }, motivo: "Outra tela" });
    const r = await lote([
      { id: camara.id, custo: { de: 10, para: 11 } },
      { id: pneu.id, precoTabela: { de: null, para: 250 }, atributos: { largura: { de: 175, para: 195 } } },
    ]);
    expect(r.statusCode).toBe(409);
    expect(r.json().erro.detalhes.conflitos).toEqual([
      { id: pneu.id, nome: pneu.nome, campo: "precoTabela", atual: 300 },
      { id: pneu.id, nome: pneu.nome, campo: "attr:largura", atual: 185 },
    ]);
    expect((await ler(camara.id)).custo).toBe(10);
    expect(await auditorias()).toHaveLength(1);
  });

  it("mudança em outro campo não é conflito, e valor que já está gravado não gera auditoria", async () => {
    await pedir("DONO", "PATCH", `/produtos/${pneu.id}`, { precoTabela: 300, motivo: "Outra tela" });
    const r = await lote([{ id: pneu.id, custo: { de: null, para: 200 } }, { id: camara.id, custo: { de: 9, para: 10 } }]);
    expect([r.statusCode, r.json()]).toEqual([200, { atualizados: 1 }]);
    expect(await ler(pneu.id)).toMatchObject({ custo: 200, precoTabela: 300 });
    expect(await auditorias()).toHaveLength(2);
  });

  it("lotes simultâneos no mesmo campo: só um grava, sem travar", async () => {
    const itens = (para: number) => [{ id: pneu.id, custo: { de: null, para } }, { id: camara.id, custo: { de: 10, para } }];
    const rs = await Promise.all([lote(itens(1)), lote(itens(2).reverse()), lote(itens(3))]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
    const [a, b] = [await ler(pneu.id), await ler(camara.id)];
    expect(a.custo).toBe(b.custo);
  });

  it("aponta a célula com valor inválido e o produto que não existe, sem gravar o resto", async () => {
    const sumido = "00000000-0000-4000-8000-000000000000";
    const r = await lote([
      { id: camara.id, custo: { de: 10, para: 99 }, atributos: { aplicacao: { de: null, para: "Barco" }, inventado: { de: null, para: 1 } } },
      { id: sumido, custo: { de: null, para: 1 } },
    ]);
    expect(r.statusCode).toBe(422);
    expect(r.json().erro.detalhes.invalidos.map((i: { id: string; campo: string | null }) => [i.id, i.campo])).toEqual([[camara.id, "attr:aplicacao"], [camara.id, "attr:inventado"], [sumido, null]]);
    expect((await ler(camara.id)).custo).toBe(10);
  });

  it("recusa sem motivo, nome, estoque, produto repetido, item vazio, casas demais e lista acima do limite; e o funcionário", async () => {
    const item = { id: pneu.id, custo: { de: null, para: 1 } };
    const status = async (itens: object[], motivo?: string) => (await lote(itens, motivo)).statusCode;
    expect(await status([item], "ab")).toBe(400);
    expect(await status([item, item])).toBe(400);
    expect(await status([])).toBe(400);
    expect(await status([{ id: pneu.id, nome: "Outro nome", saldo: 99 }])).toBe(400);
    expect(await status([{ id: pneu.id, custo: { de: null, para: 1.234 } }])).toBe(400);
    expect(await status([{ id: pneu.id, custo: { de: null, para: -1 } }])).toBe(400);
    expect(await status(Array.from({ length: LOTE_PRODUTOS_MAX + 1 }, () => item))).toBe(400);
    expect((await lote([item], "Teste", "FUNCIONARIO")).statusCode).toBe(403);
    expect((await ler(pneu.id)).custo).toBeNull();
  });
});
