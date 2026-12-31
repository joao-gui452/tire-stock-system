import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RouteOptions } from "fastify";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

/**
 * Matriz papel x rota. TODA rota da API precisa estar aqui: criar uma rota sem decidir quem pode usá-la faz
 * este teste falhar. PUBLICA = sem login; USUARIO = dono e funcionário; DONO = só o dono.
 */
const MATRIZ: Record<string, "PUBLICA" | "USUARIO" | "DONO"> = {
  "GET /health": "PUBLICA",
  "POST /auth/login": "PUBLICA",
  "POST /auth/refresh": "PUBLICA", // vale pelo cookie
  "POST /auth/logout": "PUBLICA", // vale pelo cookie
  "GET /auth/eu": "USUARIO",
  "POST /auth/primeira-senha": "USUARIO",

  "GET /produtos": "USUARIO",
  "GET /produtos/:id": "USUARIO",
  "GET /produtos/:id/movimentos": "USUARIO",
  "POST /produtos": "DONO",
  "PATCH /produtos/lote": "DONO",
  "PATCH /produtos/:id": "DONO",
  "DELETE /produtos/:id": "DONO",
  "GET /produtos/:id/juncao": "USUARIO",
  "POST /produtos/:id/juntar": "DONO",
  "POST /produtos/:id/desfazer-juncao": "DONO",

  "GET /categorias": "USUARIO",
  "POST /categorias": "DONO",
  "PATCH /categorias/:id": "DONO",
  "DELETE /categorias/:id": "DONO",

  "POST /estoque/movimentos": "USUARIO",

  "GET /fornecedores": "USUARIO",
  "POST /fornecedores": "DONO",
  "PUT /fornecedores/:id": "DONO",

  "GET /vendas": "USUARIO",
  "GET /vendas/:id": "USUARIO",
  "POST /vendas": "USUARIO",
  "POST /vendas/:id/cancelar": "DONO",

  "POST /compras/interpretar": "USUARIO",
  "POST /compras/confirmar": "USUARIO",
  "GET /compras": "USUARIO",
  "GET /compras/:id": "USUARIO",

  "GET /clientes": "USUARIO",
  "GET /clientes/inativos": "USUARIO",
  "GET /clientes/:id": "USUARIO",
  "POST /clientes": "USUARIO",
  "PATCH /clientes/:id": "DONO",
  "DELETE /clientes/:id": "DONO",

  "GET /analises/comprar": "DONO",
  "GET /analises/margem": "DONO",
  "GET /analises/giro": "DONO",
  "GET /analises/resumo": "DONO",
  "GET /analises/descontos": "DONO",

  "GET /assistente/status": "USUARIO",
  "POST /assistente/mensagens": "USUARIO",
  "GET /assistente/resumo-diario": "USUARIO",
  "GET /assistente/conversas/:id/mensagens": "USUARIO",
  "GET /assistente/propostas": "USUARIO",
  "POST /assistente/propostas/:id/confirmar": "USUARIO",
  "POST /assistente/propostas/:id/recusar": "USUARIO",

  "POST /notas-fiscais": "DONO",
  "GET /notas-fiscais": "DONO",
  "GET /notas-fiscais/:id": "DONO",
  "PATCH /notas-fiscais/:id": "DONO",
  "GET /notas-fiscais/:id/itens/:n/sugestoes": "DONO",
  "PATCH /notas-fiscais/:id/itens/:n": "DONO",
  "POST /notas-fiscais/:id/confirmar": "DONO",
  "POST /notas-fiscais/:id/descartar": "DONO",
};

/** Números que não aparecem por acaso: achá-los na resposta do funcionário é vazamento. */
const CUSTO = 123.47;
const PRECO = 200.09;
const LUCRO = "76.62";
const CUSTO_COMPRA = 131.83;
const SEGREDOS = [String(CUSTO), LUCRO, String(CUSTO_COMPRA), "263.66", "0.3829"];

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";

describe.skipIf(!temBanco)("matriz de permissões com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  const rotas: { metodo: Metodo; url: string; chave: string }[] = [];
  const token = { DONO: "", FUNCIONARIO: "" };
  let produtoId = "";
  let vendaId = "";
  let compraId = "";
  let clienteId = "";

  /** As únicas que funcionam com a senha provisória. Todo o resto espera a pessoa criar a dela. */
  const NO_PRIMEIRO_ACESSO = ["GET /auth/eu", "POST /auth/primeira-senha"];

  /** Um IP por pedido: são centenas, e aqui o limite por IP só atrapalharia. */
  let ultimoIp = 0;
  const outroIp = () => `10.2.${ultimoIp >> 8}.${ultimoIp++ & 255}`;
  const pedir = (papel: "DONO" | "FUNCIONARIO" | null, metodo: Metodo, url: string, payload?: object) =>
    app.inject({
      method: metodo, url: url.startsWith("/health") ? url : `/api/v1${url}`,
      headers: { origin: ORIGEM, ...(papel ? { authorization: `Bearer ${token[papel]}` } : {}) },
      remoteAddress: outroIp(),
      ...(payload ? { payload } : {}),
    });
  const criar = async (papel: "DONO" | "FUNCIONARIO", url: string, payload: object) => {
    const r = await pedir(papel, "POST", url, payload);
    expect(r.statusCode, `${url}: ${r.body}`).toBe(201);
    return r.json() as { id: string };
  };

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    await limparBanco();
    await criarUsuario("dono@teste.local", "DONO");
    await criarUsuario("func@teste.local", "FUNCIONARIO");
    app = await (await import("../server.js")).buildServer((r: RouteOptions) => {
      for (const metodo of [r.method].flat() as Metodo[]) {
        if ((metodo as string) === "OPTIONS") continue; // preflight do CORS
        const url = r.url.replace(/^\/api\/v1/, "");
        rotas.push({ metodo, url, chave: `${metodo === "HEAD" ? "GET" : metodo} ${url}` });
      }
    });
    for (const [papel, email] of [["DONO", "dono@teste.local"], ["FUNCIONARIO", "func@teste.local"]] as const) {
      token[papel] = (await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email, senha: SENHA_TESTE }, headers: { origin: ORIGEM } })).json().accessToken;
    }
    produtoId = (await criar("DONO", "/produtos", { nome: "Bateria Teste 60A", categoria: "Bateria", custo: CUSTO, precoTabela: PRECO, estoqueMinimo: 50 })).id;
    // Outro produto sem custo: a pendência "CUSTO" também não pode chegar ao funcionário.
    await criar("DONO", "/produtos", { nome: "Roda Teste", categoria: "Roda", precoTabela: 10 });
    compraId = (await criar("DONO", "/compras/confirmar", { motivo: "Compra teste", textoOriginal: `2x bateria @ ${CUSTO_COMPRA}`, itens: [{ produtoId, quantidade: 2, custoUnitario: CUSTO_COMPRA }] })).id;
    await pedir("DONO", "PATCH", `/produtos/${produtoId}`, { custo: CUSTO, motivo: "Volta o custo" });
    clienteId = (await criar("FUNCIONARIO", "/clientes", { nome: "Cliente Teste" })).id;
    vendaId = (await criar("FUNCIONARIO", "/vendas", { clienteId, itens: [{ produtoId, quantidade: 1, precoUnitario: PRECO }] })).id;
  });
  afterAll(async () => {
    await app.close();
    await sql.end({ timeout: 2 });
  });

  it("toda rota registrada está na matriz", () => {
    expect(rotas.length).toBeGreaterThan(40);
    expect(rotas.filter((r) => !(r.chave in MATRIZ)).map((r) => r.chave)).toEqual([]);
  });

  it("cada rota aceita só quem a matriz diz", async () => {
    const erros: string[] = [];
    for (const { metodo, url, chave } of rotas) {
      const acesso = MATRIZ[chave];
      if (acesso === "PUBLICA") continue;
      const alvo = url.replace(":id", "00000000-0000-4000-8000-000000000000").replace(":n", "1");
      // Corpo inválido de propósito: a permissão é conferida antes da validação, e nada é gravado.
      const corpo = metodo === "GET" || metodo === "HEAD" ? undefined : {};
      const [anonimo, func, dono] = [await pedir(null, metodo, alvo, corpo), await pedir("FUNCIONARIO", metodo, alvo, corpo), await pedir("DONO", metodo, alvo, corpo)].map((r) => r.statusCode);
      if (anonimo !== 401) erros.push(`${metodo} ${url}: sem login deu ${anonimo}`);
      if (acesso === "DONO" ? func !== 403 : func === 401 || func === 403) erros.push(`${metodo} ${url}: funcionário deu ${func}`);
      if (dono === 401 || dono === 403) erros.push(`${metodo} ${url}: dono deu ${dono}`);
    }
    expect(erros).toEqual([]);
  });

  it.each(["DONO", "FUNCIONARIO"] as const)("com senha provisória, %s só consegue criar a senha", async (papel) => {
    await sql`UPDATE usuario SET senha_provisoria_expira_em = now() + interval '1 hour'`;
    try {
      const erros: string[] = [];
      for (const { metodo, url, chave } of rotas) {
        if (MATRIZ[chave] === "PUBLICA") continue;
        const r = await pedir(papel, metodo, url.replace(":id", "00000000-0000-4000-8000-000000000000").replace(":n", "1"), metodo === "GET" || metodo === "HEAD" ? undefined : {});
        // HEAD não tem corpo: confere só o status.
        const recusada = r.statusCode === 403 && (metodo === "HEAD" || r.json().erro.codigo === "SENHA_PROVISORIA");
        if (recusada === NO_PRIMEIRO_ACESSO.includes(chave)) erros.push(`${metodo} ${url}: deu ${r.statusCode}`);
      }
      expect(erros).toEqual([]);
    } finally {
      await sql`UPDATE usuario SET senha_provisoria_expira_em = NULL`;
    }
  });

  it("nenhuma leitura do funcionário traz custo, margem ou lucro; as mesmas do dono trazem", async () => {
    const leituras = [
      "/produtos", `/produtos/${produtoId}`, `/produtos/${produtoId}/movimentos`, "/vendas", `/vendas/${vendaId}`,
      "/compras", `/compras/${compraId}`, `/clientes/${clienteId}`,
    ];
    for (const url of leituras) {
      const dono = await pedir("DONO", "GET", url);
      const func = await pedir("FUNCIONARIO", "GET", url);
      expect(func.statusCode, url).toBe(200);
      expect(SEGREDOS.some((s) => dono.body.includes(s)), `${url} (dono): ${dono.body}`).toBe(true);
      expect(SEGREDOS.filter((s) => func.body.includes(s)), `${url} (funcionário)`).toEqual([]);
      expect(func.body, url).not.toContain('"CUSTO"');
    }
    for (const url of ["/clientes", "/clientes/inativos", "/categorias", "/fornecedores", "/assistente/resumo-diario", "/assistente/propostas"]) {
      const func = await pedir("FUNCIONARIO", "GET", url);
      expect(func.statusCode, url).toBe(200);
      expect(SEGREDOS.filter((s) => func.body.includes(s)), url).toEqual([]);
    }
  });

  it("as respostas de quem grava também não trazem custo ao funcionário", async () => {
    const venda = await pedir("FUNCIONARIO", "POST", "/vendas", { itens: [{ produtoId, quantidade: 1, precoUnitario: PRECO }] });
    const previa = await pedir("FUNCIONARIO", "POST", "/compras/interpretar", { texto: "2x bateria teste 60A" });
    const compra = await pedir("FUNCIONARIO", "POST", "/compras/confirmar", { motivo: "Reposição", itens: [{ produtoId, quantidade: 1 }] });
    expect([venda.statusCode, previa.statusCode, compra.statusCode]).toEqual([201, 200, 201]);
    expect(previa.json().linhas[0].melhor.produtoId).toBe(produtoId);
    for (const r of [venda, previa, compra]) expect(SEGREDOS.filter((s) => r.body.includes(s))).toEqual([]);
  });

  it("funcionário não descobre o custo por tentativa: o valor certo é recusado igual ao errado", async () => {
    const tentar = (custoUnitario: number) => pedir("FUNCIONARIO", "POST", "/compras/confirmar", { motivo: "Tentativa", itens: [{ produtoId, quantidade: 1, custoUnitario }] });
    const [certo, errado] = [await tentar(CUSTO), await tentar(CUSTO + 1)];
    expect(certo.statusCode).toBe(403);
    expect(certo.body).toBe(errado.body);
  });

  it("pedido sem login conta no limite por IP em toda rota (login antes do limite deixaria tentar sem fim)", async () => {
    for (const { metodo, url, chave } of rotas) {
      if (MATRIZ[chave] === "PUBLICA") continue;
      const r = await pedir(null, metodo, url.replace(":id", "00000000-0000-4000-8000-000000000000").replace(":n", "1"));
      expect(r.headers["x-ratelimit-limit"], chave).toBeDefined();
    }
  });

  it("corpo gigante sem login é recusado sem ser lido", async () => {
    const r = await app.inject({ method: "POST", url: "/api/v1/assistente/mensagens", headers: { "content-type": "application/json" }, payload: `{"texto":"${"a".repeat(13 * 1024 * 1024)}"}` });
    expect(r.statusCode).toBe(401); // 413 indicaria que o servidor chegou a olhar o corpo
  });

  it("lista gigante de itens errados tem resposta curta, com ou sem login e nas rotas públicas", async () => {
    const itens = `[${"{},".repeat(40_000)}{}]`; // cabe no limite do corpo: o que segura é o limite da lista
    const mandar = (url: string, corpo: string, papel: "DONO" | null) =>
      app.inject({ method: "POST", url: `/api/v1${url}`, payload: corpo, remoteAddress: outroIp(), headers: { "content-type": "application/json", origin: ORIGEM, ...(papel ? { authorization: `Bearer ${token[papel]}` } : {}) } });
    const casos = [
      ["/vendas", `{"itens":${itens}}`, 400], ["/compras/confirmar", `{"motivo":"Teste","itens":${itens}}`, 400],
      ["/estoque/movimentos", `{"motivo":"Teste","itens":${itens}}`, 400], ["/categorias", `{"nome":"Teste","motivo":"Teste","atributos":${itens}}`, 400],
    ] as const;
    for (const [url, corpo, status] of casos) {
      expect((await mandar(url, corpo, null)).statusCode, url).toBe(401);
      const r = await mandar(url, corpo, "DONO");
      expect(r.statusCode, url).toBe(status);
      expect(r.body.length, url).toBeLessThan(2000);
    }
    const login = await mandar("/auth/login", `{"email":${itens},"senha":1}`, null);
    expect(login.statusCode).toBe(400);
    expect(login.body.length).toBeLessThan(2000);
    // Muitos erros legítimos (lista dentro do limite) também não viram uma resposta enorme.
    const muitos = await mandar("/vendas", `{"itens":[${"{},".repeat(99)}{}]}`, "DONO");
    expect(muitos.json().erro.detalhes).toHaveLength(20);
    expect((await mandar("/vendas", `{"itens":"${"a".repeat(200 * 1024)}"}`, "DONO")).statusCode).toBe(413);
  });

  it("cabeçalhos: sem cache, sem quadro e HSTS só deste endereço", async () => {
    const r = await pedir("FUNCIONARIO", "GET", "/clientes");
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["content-security-policy"]).toBe("default-src 'none';frame-ancestors 'none'");
    expect(r.headers["strict-transport-security"]).toBe("max-age=31536000");
    expect(r.headers["access-control-allow-origin"]).toBe(ORIGEM);
  });
});
