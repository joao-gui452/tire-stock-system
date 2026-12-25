import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TIPOS_MOVIMENTO, type Movimento, type Papel } from "@borracharia/shared";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

const PAPEIS_TESTE = ["DONO", "FUNCIONARIO"] as const satisfies readonly Papel[];

describe.skipIf(!temBanco)("lançamento manual de estoque com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let svc: typeof import("./estoque.service.js");
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  const token = { DONO: "", FUNCIONARIO: "" };
  let donoId = "";
  let produtoId = "";

  const pedir = (papel: Papel, method: "GET" | "POST", url: string, payload?: object) =>
    app.inject({ method, url: `/api/v1${url}`, headers: { origin: ORIGEM, authorization: `Bearer ${token[papel]}` }, ...(payload ? { payload } : {}) });
  const lancar = (papel: Papel, ...itens: object[]) =>
    pedir(papel, "POST", "/estoque/movimentos", { motivo: "Lançamento teste", itens: itens.map((i) => ({ produtoId, ...i })) });
  const historico = async (papel: Papel) => (await pedir(papel, "GET", `/produtos/${produtoId}/movimentos`)).json<Movimento[]>();

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    svc = await import("./estoque.service.js");
    await limparBanco();
    donoId = await criarUsuario("dono@teste.local", "DONO");
    await criarUsuario("func@teste.local", "FUNCIONARIO");
    app = await (await import("../server.js")).buildServer();
    for (const [papel, email] of [["DONO", "dono@teste.local"], ["FUNCIONARIO", "func@teste.local"]] as const) {
      token[papel] = (await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email, senha: SENHA_TESTE }, headers: { origin: ORIGEM } })).json().accessToken;
    }
  });
  beforeEach(async () => {
    const [p] = await sql<{ id: string }[]>`INSERT INTO produto (nome, categoria, preco_tabela) VALUES (${`Bateria ${Math.random()}`}, 'Bateria', 200) RETURNING id`;
    if (!p) throw new Error("INSERT de produto não retornou linha");
    produtoId = p.id;
    await sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, motivo) VALUES (${produtoId}, 'INVENTARIO', 10, 'Contagem inicial')`;
  });
  afterAll(async () => {
    await app.close();
    await sql.end({ timeout: 2 });
  });

  describe.each(PAPEIS_TESTE)("%s", (papel) => {
    it.each([
      ["VENDA com preço livre", { tipo: "VENDA", quantidade: -1, precoUnitario: 1 }],
      ["VENDA sem preço", { tipo: "VENDA", quantidade: -1 }],
      ["INVENTARIO", { tipo: "INVENTARIO", quantidade: 5 }],
      ["PERDA com preço", { tipo: "PERDA", quantidade: -1, precoUnitario: 1 }],
      ["AJUSTE com preço", { tipo: "AJUSTE", quantidade: 1, precoUnitario: 1 }],
    ])("não lança %s, nem no meio de um lote válido", async (_nome, item) => {
      expect((await lancar(papel, item)).statusCode).toBe(400);
      expect((await lancar(papel, { tipo: "AJUSTE", quantidade: 1 }, item)).statusCode).toBe(400);
      expect(await historico(papel)).toHaveLength(1); // só a contagem inicial
    });

    it("continua lançando entrada, ajuste e perda", async () => {
      const r = await lancar(papel, { tipo: "COMPRA", quantidade: 2, precoUnitario: 50 }, { tipo: "AJUSTE", quantidade: -1, precoUnitario: null }, { tipo: "PERDA", quantidade: -1 });
      expect(r.statusCode, r.body).toBe(201);
      expect(r.json()).toEqual({ registrados: 3 });
    });

    it("vender por /vendas segue gravando VENDA, e o histórico mostra todos os tipos", async () => {
      await lancar(papel, { tipo: "COMPRA", quantidade: 2 }, { tipo: "AJUSTE", quantidade: -1 }, { tipo: "PERDA", quantidade: -1 });
      const semMotivo = await pedir(papel, "POST", "/vendas", { itens: [{ produtoId, quantidade: 1, precoUnitario: 1 }] });
      expect(semMotivo.statusCode).toBe(400);
      expect(semMotivo.json().erro.mensagem).toContain("informe o motivo");
      const venda = await pedir(papel, "POST", "/vendas", { itens: [{ produtoId, quantidade: 1, precoUnitario: 200 }] });
      expect(venda.statusCode, venda.body).toBe(201);
      expect((await historico(papel)).map((m) => m.tipo).sort()).toEqual([...TIPOS_MOVIMENTO].sort());
    });
  });

  it.each([
    ["VENDA", -1, null],
    ["INVENTARIO", 1, null],
    ["PERDA", -1, 1],
  ])("o service recusa %s mesmo sem passar pela rota", async (tipo, quantidade, precoUnitario) => {
    // JSON.parse: simula quem chega ao service sem a checagem do TypeScript.
    const lote = JSON.parse(JSON.stringify({ motivo: "Teste", itens: [{ produtoId, tipo, quantidade, precoUnitario }] }));
    await expect(svc.registrarLote(lote, donoId)).rejects.toMatchObject({ codigo: "REGRA_NEGOCIO" });
  });
});
