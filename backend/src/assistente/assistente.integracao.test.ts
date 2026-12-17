import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PayloadProposta } from "@borracharia/shared";
import { signAcessoParaTeste } from "./teste-auth.js";

/**
 * Integração com Postgres REAL (banco descartável com as migrations aplicadas).
 * Roda só com TEST_DATABASE_URL definido; caso contrário é pulado.
 */
const temBanco = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!temBanco)("assistente com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let svc: typeof import("./propostas.service.js");
  let orq: typeof import("./orquestrador.js");
  let ferr: typeof import("./ferramentas.js");
  let cons: typeof import("./consumo.js");
  let conv: typeof import("./conversas.js");
  let donoId = "";
  let funcId = "";
  let produtoId = "";
  let produto2Id = "";

  const saldo = async (id: string): Promise<number> => {
    const [l] = await sql<{ saldo: number }[]>`SELECT saldo FROM saldo_estoque WHERE produto_id = ${id}`;
    return l?.saldo ?? 0;
  };
  const dono = () => ({ id: donoId, nome: "Dono", papel: "DONO" as const });
  const func = () => ({ id: funcId, nome: "Func", papel: "FUNCIONARIO" as const });

  beforeAll(async () => {
    // Estes testes fazem TRUNCATE: só rodam em banco descartável (nome com "teste" ou "_f<N>").
    const nomeBanco = new URL(process.env.TEST_DATABASE_URL ?? "postgres://x/x").pathname.slice(1);
    if (!/teste|_f\d+|descartavel/i.test(nomeBanco)) throw new Error(`Recusando TRUNCATE no banco "${nomeBanco}": use um banco de teste`);
    ({ sql } = await import("../lib/db.js"));
    svc = await import("./propostas.service.js");
    orq = await import("./orquestrador.js");
    ferr = await import("./ferramentas.js");
    cons = await import("./consumo.js");
    conv = await import("./conversas.js");
    await sql`TRUNCATE proposta_ia, mensagem, conversa, consumo_ia, auditoria, compra_item, compra, movimento_estoque, venda_item, venda, produto, usuario RESTART IDENTITY CASCADE`;
    const [d] = await sql<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ('Dono', 'dono@t.local', 'x', 'DONO') RETURNING id`;
    const [f] = await sql<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES ('Func', 'func@t.local', 'x', 'FUNCIONARIO') RETURNING id`;
    const [p] = await sql<{ id: string }[]>`INSERT INTO produto (nome, categoria, custo, preco_tabela, estoque_minimo) VALUES ('Pneu 175/70 R13', 'Pneu', 250, 385, 2) RETURNING id`;
    const [p2] = await sql<{ id: string }[]>`INSERT INTO produto (nome, categoria, custo, preco_tabela) VALUES ('Bateria Moura 60A', 'Bateria', 300, 450) RETURNING id`;
    donoId = d!.id;
    funcId = f!.id;
    produtoId = p!.id;
    produto2Id = p2!.id;
    await sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, motivo, usuario_id) VALUES (${produtoId}, 'INVENTARIO', 10, 'Estoque inicial', ${donoId})`;
  });

  afterAll(async () => {
    await sql.end({ timeout: 2 });
  });

  it("criar proposta NÃO altera estoque, preço nem auditoria de negócio", async () => {
    const antesMov = (await sql`SELECT count(*)::int AS n FROM movimento_estoque`)[0]!.n as number;
    const p = await svc.criarProposta({ tipo: "AJUSTAR_ESTOQUE", produtoId, quantidade: -3, motivo: "Quebraram 3 no depósito" }, func(), null);
    expect(p.status).toBe("PENDENTE");
    expect(p.resumo).toContain("Estoque 10 → 7");
    expect(await saldo(produtoId)).toBe(10);
    expect((await sql`SELECT count(*)::int AS n FROM movimento_estoque`)[0]!.n).toBe(antesMov);
  });

  it("confirmar executa pelo serviço de estoque e é IDEMPOTENTE", async () => {
    const p = await svc.criarProposta({ tipo: "AJUSTAR_ESTOQUE", produtoId, quantidade: -2, motivo: "Perda no transporte" }, func(), null);
    const antes = await saldo(produtoId);
    const c1 = await svc.confirmarProposta(p.id, func());
    const c2 = await svc.confirmarProposta(p.id, func());
    expect(c1.status).toBe("CONFIRMADA");
    expect(c2.status).toBe("CONFIRMADA");
    expect(await saldo(produtoId)).toBe(antes - 2); // só uma vez
    const [m] = await sql<{ motivo: string; origem: string; usuarioId: string }[]>`SELECT motivo, origem, usuario_id FROM movimento_estoque WHERE produto_id = ${produtoId} ORDER BY id DESC LIMIT 1`;
    expect(m?.motivo).toBe("Perda no transporte [via assistente]");
    expect(m?.origem).toBe("assistente");
    expect(m?.usuarioId).toBe(funcId);
  });

  it("duas confirmações simultâneas executam uma única vez", async () => {
    const p = await svc.criarProposta({ tipo: "AJUSTAR_ESTOQUE", produtoId, quantidade: -1, motivo: "Corrida de confirmação" }, dono(), null);
    const antes = await saldo(produtoId);
    const [a, b] = await Promise.all([svc.confirmarProposta(p.id, dono()), svc.confirmarProposta(p.id, dono())]);
    expect([a.status, b.status]).toEqual(["CONFIRMADA", "CONFIRMADA"]);
    expect(await saldo(produtoId)).toBe(antes - 1);
  });

  it("falha na execução (estoque insuficiente) devolve a proposta a PENDENTE com o erro", async () => {
    const p = await svc.criarProposta({ tipo: "AJUSTAR_ESTOQUE", produtoId, quantidade: -999, motivo: "Impossível" }, dono(), null);
    await expect(svc.confirmarProposta(p.id, dono())).rejects.toMatchObject({ codigo: "REGRA_NEGOCIO" });
    const [l] = await sql<{ status: string; erro: string | null }[]>`SELECT status, erro FROM proposta_ia WHERE id = ${p.id}`;
    expect(l?.status).toBe("PENDENTE");
    expect(l?.erro).toMatch(/insuficiente/);
  });

  it("ALTERAR_PRECO: funcionário não propõe nem confirma; dono confirma com auditoria", async () => {
    const payload: PayloadProposta = { tipo: "ALTERAR_PRECO", produtoId, precoTabela: 410, motivo: "Reajuste do fornecedor" };
    await expect(svc.criarProposta(payload, func(), null)).rejects.toMatchObject({ codigo: "PROIBIDO" });
    const p = await svc.criarProposta(payload, dono(), null);
    await expect(svc.confirmarProposta(p.id, func())).rejects.toMatchObject({ codigo: "PROIBIDO" });
    expect((await svc.confirmarProposta(p.id, dono())).status).toBe("CONFIRMADA");
    const [pr] = await sql<{ precoTabela: number }[]>`SELECT preco_tabela FROM produto WHERE id = ${produtoId}`;
    expect(pr?.precoTabela).toBe(410);
    const [a] = await sql<{ motivo: string; acao: string }[]>`SELECT motivo, acao FROM auditoria WHERE entidade = 'produto' AND entidade_id = ${produtoId} ORDER BY id DESC LIMIT 1`;
    expect(a).toMatchObject({ acao: "ALTERAR", motivo: "Reajuste do fornecedor [via assistente]" });
  });

  it("LANCAR_COMPRA: entra no estoque pelo serviço de compras", async () => {
    const antes = await saldo(produto2Id);
    const p = await svc.criarProposta(
      { tipo: "LANCAR_COMPRA", motivo: "Compra conforme nota", fornecedorId: null, itens: [{ produtoId: produto2Id, quantidade: 4, custoUnitario: null }] },
      func(),
      null,
    );
    await svc.confirmarProposta(p.id, func());
    expect(await saldo(produto2Id)).toBe(antes + 4);
    expect((await sql`SELECT count(*)::int AS n FROM compra`)[0]!.n).toBeGreaterThan(0);
  });

  it("recusar impede a confirmação; só o dono ou o autor resolvem", async () => {
    const p = await svc.criarProposta({ tipo: "AJUSTAR_ESTOQUE", produtoId, quantidade: 1, motivo: "Contagem nova" }, func(), null);
    const outro = { id: donoId, nome: "X", papel: "FUNCIONARIO" as const };
    await expect(svc.recusarProposta(p.id, outro)).rejects.toMatchObject({ codigo: "PROIBIDO" });
    expect((await svc.recusarProposta(p.id, func())).status).toBe("RECUSADA");
    await expect(svc.confirmarProposta(p.id, func())).rejects.toMatchObject({ codigo: "CONFLITO" });
  });

  it("proposta com mais de 24h expira e não executa", async () => {
    const p = await svc.criarProposta({ tipo: "AJUSTAR_ESTOQUE", produtoId, quantidade: 5, motivo: "Antiga demais" }, dono(), null);
    await sql`UPDATE proposta_ia SET criada_em = now() - interval '25 hours' WHERE id = ${p.id}`;
    const antes = await saldo(produtoId);
    await expect(svc.confirmarProposta(p.id, dono())).rejects.toMatchObject({ codigo: "CONFLITO" });
    expect(await saldo(produtoId)).toBe(antes);
    const [l] = await sql<{ status: string }[]>`SELECT status FROM proposta_ia WHERE id = ${p.id}`;
    expect(l?.status).toBe("EXPIRADA");
  });

  it("conversa completa com IA simulada: propõe, não grava, e o consumo do dia é somado", async () => {
    const antes = await saldo(produtoId);
    const respostas = [
      {
        stop_reason: "tool_use",
        content: [{ type: "tool_use", id: "tu_1", name: "propor_ajuste_estoque", input: { produtoId, quantidade: -1, motivo: "Cliente devolveu avariado" } }],
        usage: { input_tokens: 1000, output_tokens: 100 },
      },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Proposta pronta." }], usage: { input_tokens: 1200, output_tokens: 50 } },
    ];
    const ia = { criarMensagem: async () => respostas.shift() as never };
    const gastoAntes = await cons.consumoPostgres.gastoHojeUsd();
    const r = await orq.conversar(
      {
        ia,
        ferramentas: ferr.criarRegistro(),
        consumo: cons.consumoPostgres,
        conversas: conv.conversasPostgres,
        criarProposta: svc.criarProposta,
        modelos: { rapido: "claude-haiku-5-5", analise: "claude-sonnet-5-5" },
        limiteDiarioUsd: 50,
        fusoHorario: "America/Sao_Paulo",
        agora: () => new Date(),
      },
      func(),
      { conversaId: null, texto: "devolveram 1 pneu avariado", imagemBase64: null, imagemTipo: null },
    );
    expect(r.propostas).toHaveLength(1);
    expect(r.propostas[0]?.status).toBe("PENDENTE");
    expect(await saldo(produtoId)).toBe(antes); // IA nunca grava
    expect((await cons.consumoPostgres.gastoHojeUsd()) - gastoAntes).toBeGreaterThan(0);
    const hist = await conv.conversasPostgres.historico(r.conversaId);
    expect(hist.map((m) => m.papel)).toEqual(["user", "assistant"]);
  });

  it("conversa de outro usuário não é acessível", async () => {
    const id = await conv.conversasPostgres.abrir(null, donoId);
    await expect(conv.conversasPostgres.abrir(id, funcId)).rejects.toMatchObject({ codigo: "NAO_ENCONTRADO" });
  });

  it("rota de mensagens sem chave responde 503 e o status explica", async () => {
    const { buildServer } = await import("../server.js");
    const app = await buildServer();
    const token = signAcessoParaTeste(donoId, "DONO", "Dono");
    const st = await app.inject({ method: "GET", url: "/api/v1/assistente/status", headers: { authorization: `Bearer ${token}` } });
    expect(st.statusCode).toBe(200);
    expect(st.json()).toMatchObject({ ativo: false, limiteDiarioUsd: 2 });
    expect(st.json().motivo).toMatch(/ANTHROPIC_API_KEY/);
    const msg = await app.inject({
      method: "POST",
      url: "/api/v1/assistente/mensagens",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      payload: { texto: "oi" },
    });
    expect(msg.statusCode).toBe(503);
    expect(msg.json().erro.codigo).toBe("ASSISTENTE_INATIVO");
    const resumo = await app.inject({ method: "GET", url: "/api/v1/assistente/resumo-diario", headers: { authorization: `Bearer ${token}` } });
    expect(resumo.statusCode).toBe(200);
    expect(resumo.json().texto).toMatch(/alerta|em ordem/);
    await app.close();
  });
});
