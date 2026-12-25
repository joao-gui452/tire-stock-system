import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

const EMAIL = "dono@teste.local";
const SESSAO = "borracharia_sessao";
const APARELHO = "borracharia_aparelho";

describe.skipIf(!temBanco)("sessão com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  let id = "";
  let ultimoIp = 0;

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
  });
  beforeEach(async () => {
    await limparBanco();
    id = await criarUsuario(EMAIL, "DONO");
    await app?.close();
    app = await (await import("../server.js")).buildServer(); // contagens de tentativa zeradas
  });
  afterAll(async () => {
    await app.close();
    await sql.end({ timeout: 2 });
  });

  type Cookies = Record<string, string>;
  const post = (url: string, cookies: Cookies = {}, headers: Record<string, string> = { origin: ORIGEM }) =>
    app.inject({ method: "POST", url: `/api/v1${url}`, cookies, headers });
  /** Um IP por chamada: aqui interessa o limite por conta, não o por IP. */
  const entrar = (senha = SENHA_TESTE, cookies: Cookies = {}, email = EMAIL) =>
    app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email, senha }, cookies, headers: { origin: ORIGEM }, remoteAddress: `10.1.${ultimoIp >> 8}.${ultimoIp++ & 255}` });
  const cookieDe = (r: Awaited<ReturnType<typeof entrar>>, nome: string) => r.cookies.find((c) => c.name === nome)?.value ?? "";
  const eu = (token: string) => app.inject({ method: "GET", url: "/api/v1/auth/eu", headers: { authorization: `Bearer ${token}` } });

  it("login, refresh com rotação e logout", async () => {
    const l = await entrar();
    expect(l.statusCode).toBe(200);
    expect(l.cookies.find((c) => c.name === SESSAO)).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
    expect(l.headers["cache-control"]).toBe("no-store");
    expect((await eu(l.json().accessToken)).json()).toEqual({ id, nome: "Teste DONO", email: EMAIL, papel: "DONO", senhaProvisoria: false });

    const r = await post("/auth/refresh", { [SESSAO]: cookieDe(l, SESSAO) });
    expect(r.statusCode).toBe(200);
    expect(cookieDe(r, SESSAO)).not.toBe(cookieDe(l, SESSAO));

    expect((await post("/auth/logout", { [SESSAO]: cookieDe(r, SESSAO) })).statusCode).toBe(204);
    expect((await post("/auth/refresh", { [SESSAO]: cookieDe(r, SESSAO) })).statusCode).toBe(401);
  });

  it("reuso de um token já trocado encerra todas as sessões do usuário", async () => {
    const l = await entrar();
    const outroAparelho = await entrar();
    const r = await post("/auth/refresh", { [SESSAO]: cookieDe(l, SESSAO) });
    expect((await post("/auth/refresh", { [SESSAO]: cookieDe(l, SESSAO) })).statusCode).toBe(401);
    expect((await post("/auth/refresh", { [SESSAO]: cookieDe(r, SESSAO) })).statusCode).toBe(401);
    expect((await post("/auth/refresh", { [SESSAO]: cookieDe(outroAparelho, SESSAO) })).statusCode).toBe(401);
  });

  it("dois refresh simultâneos com o mesmo token nunca deixam sessão viva para trás", async () => {
    const l = await entrar();
    const rs = await Promise.all(Array.from({ length: 6 }, () => post("/auth/refresh", { [SESSAO]: cookieDe(l, SESSAO) })));
    expect(rs.filter((r) => r.statusCode === 200)).toHaveLength(1);
    const [vivas] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM refresh_token WHERE revogado_em IS NULL`;
    expect(vivas?.n).toBe(0);
  });

  it.each([
    ["desativado", () => sql`UPDATE usuario SET ativo = false WHERE id = ${id}`],
    ["com a senha trocada", async () => sql`UPDATE usuario SET senha_hash = ${await bcrypt.hash("outra-senha-ficticia", 10)} WHERE id = ${id}`],
  ])("usuário %s perde o acesso na hora, sem esperar o token vencer", async (_nome, mudar) => {
    const token = (await entrar()).json().accessToken as string;
    expect((await eu(token)).statusCode).toBe(200);
    await mudar();
    expect((await eu(token)).statusCode).toBe(401);
  });

  it("login que estava no meio quando a senha mudou não abre sessão com a senha antiga", async () => {
    const novo = await bcrypt.hash("outra-senha-ficticia", 10);
    let login: ReturnType<typeof entrar> | undefined;
    await sql.begin(async (tx) => {
      await tx`UPDATE usuario SET senha_hash = ${novo} WHERE id = ${id}`;
      login = entrar(); // lê a senha antiga e para na trava da linha
      login.catch(() => undefined);
      await expect.poll(async () => (await sql`SELECT 1 FROM pg_locks WHERE NOT granted`).length, { timeout: 5000 }).toBeGreaterThan(0);
    });
    expect((await login)?.statusCode).toBe(401);
    expect((await sql`SELECT 1 FROM refresh_token WHERE revogado_em IS NULL`).length).toBe(0);
  });

  it("dono rebaixado a funcionário perde as rotas do dono na hora", async () => {
    const authorization = `Bearer ${(await entrar()).json().accessToken}`;
    const resumo = () => app.inject({ method: "GET", url: "/api/v1/analises/resumo", headers: { authorization } });
    expect((await resumo()).statusCode).toBe(200);
    await sql`UPDATE usuario SET papel = 'FUNCIONARIO' WHERE id = ${id}`;
    expect((await resumo()).statusCode).toBe(403);
  });

  it("subdomínio irmão não usa o cookie: Origin diferente, 'null' ou ausente é recusado e a sessão segue intacta", async () => {
    const l = await entrar();
    const cookies = { [SESSAO]: cookieDe(l, SESSAO) };
    for (const url of ["/auth/refresh", "/auth/logout", "/auth/login"]) {
      for (const h of [{ origin: "https://outro.exemplo.test" }, { origin: "null" }, { origin: `${ORIGEM}.mau.test` }, {}] as Record<string, string>[]) {
        const r = await post(url, cookies, h);
        expect(r.statusCode).toBe(403);
        expect(r.headers["access-control-allow-origin"]).toBeUndefined();
      }
    }
    expect((await post("/auth/refresh", cookies)).statusCode).toBe(200);
  });

  it("rota que muda dados recusa Origin estranho mesmo com token válido", async () => {
    const authorization = `Bearer ${(await entrar()).json().accessToken}`;
    const criar = (origin?: string) => app.inject({ method: "POST", url: "/api/v1/clientes", payload: { nome: "Cliente Teste" }, headers: { authorization, ...(origin ? { origin } : {}) } });
    expect((await criar("https://outro.exemplo.test")).statusCode).toBe(403);
    expect((await criar(ORIGEM)).statusCode).toBe(201);
  });

  it("estranho esgota as tentativas da conta, mas o aparelho que já entrou continua entrando", async () => {
    const aparelho = { [APARELHO]: cookieDe(await entrar(), APARELHO) };
    const estranhos = [];
    for (let i = 0; i < 12; i++) estranhos.push((await entrar("senha errada")).statusCode);
    expect(estranhos.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(estranhos.slice(10)).toEqual([429, 429]);
    expect((await entrar()).statusCode).toBe(429); // nem com a senha certa: não vira oráculo
    expect((await entrar(SENHA_TESTE, aparelho)).statusCode).toBe(200);
  }, 30_000);

  it("resposta igual para e-mail inexistente, senha errada e conta desativada, inclusive no bloqueio", async () => {
    const errada = await entrar("senha errada");
    const inexistente = await entrar("senha errada", {}, "ninguem@teste.local");
    await sql`UPDATE usuario SET ativo = false WHERE id = ${id}`;
    const desativada = await entrar();
    expect(inexistente.statusCode).toBe(401);
    expect(inexistente.body).toBe(errada.body);
    expect(desativada.body).toBe(errada.body);
    for (let i = 0; i < 9; i++) await entrar("senha errada", {}, "ninguem@teste.local");
    expect((await entrar("senha errada", {}, "ninguem@teste.local")).statusCode).toBe(429);
  }, 30_000);

  it("a API não sobe enquanto alguém usa a senha de exemplo", async () => {
    const { recusarSenhaDeExemplo } = await import("./senha-exemplo.js");
    const { SENHA_EXEMPLO } = await import("../config/exemplos.js");
    await expect(recusarSenhaDeExemplo()).resolves.toBeUndefined();
    await sql`UPDATE usuario SET senha_hash = ${await bcrypt.hash(SENHA_EXEMPLO, 10)}`;
    await expect(recusarSenhaDeExemplo()).rejects.toThrow(EMAIL);
  });
});
