import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

const EMAIL = "dono@teste.local";
const NOVA = "frase-nova-ficticia";
const SESSAO = "borracharia_sessao";

describe.skipIf(!temBanco)("senha provisória com banco real", () => {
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
    await vencerEm("1 hour");
    await app?.close();
    app = await (await import("../server.js")).buildServer();
  });
  afterAll(async () => {
    await app.close();
    await sql.end({ timeout: 2 });
  });

  const vencerEm = (prazo: string) => sql`UPDATE usuario SET senha_provisoria_expira_em = now() + ${prazo}::interval WHERE id = ${id}`;
  const outroIp = () => `10.3.0.${ultimoIp++ & 255}`;
  const entrar = (senha = SENHA_TESTE) =>
    app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email: EMAIL, senha }, headers: { origin: ORIGEM }, remoteAddress: outroIp() });
  const criar = (token: string, senha = NOVA, remoteAddress = outroIp()) =>
    app.inject({ method: "POST", url: "/api/v1/auth/primeira-senha", payload: { senha }, headers: { origin: ORIGEM, authorization: `Bearer ${token}` }, remoteAddress });
  const renovar = (r: Awaited<ReturnType<typeof entrar>>) =>
    app.inject({ method: "POST", url: "/api/v1/auth/refresh", headers: { origin: ORIGEM }, cookies: { [SESSAO]: r.cookies.find((c) => c.name === SESSAO)?.value ?? "" } });
  const produtos = (token: string) => app.inject({ method: "GET", url: "/api/v1/produtos", headers: { authorization: `Bearer ${token}` } });

  it("primeiro acesso: só depois de criar a senha o sistema abre, e a provisória e as outras sessões morrem", async () => {
    const outra = await entrar();
    const login = await entrar();
    expect(login.json().usuario.senhaProvisoria).toBe(true);
    expect((await produtos(login.json().accessToken)).json().erro.codigo).toBe("SENHA_PROVISORIA");

    const r = await criar(login.json().accessToken);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().usuario.senhaProvisoria).toBe(false);
    expect((await produtos(r.json().accessToken)).statusCode).toBe(200);

    expect((await produtos(login.json().accessToken)).statusCode).toBe(401);
    expect((await entrar()).statusCode).toBe(401);
    expect((await entrar(NOVA)).json().usuario.senhaProvisoria).toBe(false);
    expect((await renovar(r)).statusCode).toBe(200);
    expect((await renovar(outra)).statusCode).toBe(401);
  });

  it("a segunda troca é recusada", async () => {
    const r = await criar((await entrar()).json().accessToken);
    const segunda = await criar(r.json().accessToken, "mais-uma-senha-ficticia");
    expect(segunda.statusCode).toBe(409);
    expect((await entrar(NOVA)).statusCode).toBe(200);
  });

  it("de várias trocas simultâneas só uma vale", async () => {
    const token = (await entrar()).json().accessToken;
    const rs = await Promise.all([1, 2, 3, 4].map((n) => criar(token, `${NOVA}-${n}`)));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 401, 401, 401]);
    const [n] = await sql<{ trocas: number; vivas: number }[]>`
      SELECT (SELECT count(*)::int FROM auditoria) AS trocas, (SELECT count(*)::int FROM refresh_token WHERE revogado_em IS NULL) AS vivas`;
    expect(n).toEqual({ trocas: 1, vivas: 1 });
  });

  it("recusa senha fraca, repetida ou curta, e continua provisória", async () => {
    const token = (await entrar()).json().accessToken;
    for (const ruim of ["curta", "aaaaaaaaaaaaaaaa", SENHA_TESTE]) expect((await criar(token, ruim)).statusCode, ruim).toBe(400);
    expect((await criar(token, SENHA_TESTE)).json().erro.mensagem).toBe("Escolha uma senha diferente da provisória");
    expect((await produtos(token)).statusCode).toBe(403);
  });

  it("limita as tentativas por IP e por conta, com mensagem em português", async () => {
    const token = (await entrar()).json().accessToken;
    const mesmoIp = [];
    for (let i = 0; i < 6; i++) mesmoIp.push(await criar(token, "curta", "10.4.0.1"));
    expect(mesmoIp.at(-1)?.statusCode).toBe(429);
    expect(mesmoIp.at(-1)?.json().erro.mensagem).toContain("Aguarde");
    const porConta = [];
    for (let i = 0; i < 11; i++) porConta.push((await criar(token, SENHA_TESTE)).statusCode);
    expect(porConta).toEqual([...Array<number>(10).fill(400), 429]);
  }, 30_000);

  it("vencida: o login explica, a sessão aberta para e a troca é recusada", async () => {
    const aberta = await entrar();
    await vencerEm("-1 second");
    const login = await entrar();
    expect([login.statusCode, login.json().erro.codigo]).toEqual([403, "SENHA_PROVISORIA_EXPIRADA"]);
    expect(login.cookies).toEqual([]);
    expect((await entrar("senha errada")).statusCode).toBe(401); // só quem acerta a senha descobre
    expect((await criar(aberta.json().accessToken)).json().erro.codigo).toBe("SENHA_PROVISORIA_EXPIRADA");
    expect((await renovar(aberta)).statusCode).toBe(401);
  });

  it("a auditoria registra a troca sem senha nem hash", async () => {
    await criar((await entrar()).json().accessToken);
    const linhas = await sql`SELECT usuario_id, acao, antes, depois, motivo FROM auditoria`;
    expect([...linhas]).toEqual([{ usuarioId: id, acao: "TROCAR_SENHA", antes: { senhaProvisoria: true }, depois: { senhaProvisoria: false }, motivo: "Primeiro acesso" }]);
  });

  /** Roda um programa de src/cli como o servidor roda: a senha entra pela entrada padrão. */
  const rodar = (cli: string, args: string[], entrada = "", ambiente: Record<string, string> = {}) =>
    new Promise<{ codigo: number | null; saida: string }>((ok, falha) => {
      const p = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL(`../cli/${cli}`, import.meta.url)), ...args], { env: { ...process.env, ...ambiente } });
      let saida = "";
      for (const s of [p.stdout, p.stderr]) s.on("data", (d: Buffer) => (saida += d.toString()));
      p.on("error", falha);
      p.on("close", (codigo) => ok({ codigo, saida }));
      p.stdin.end(entrada);
    });
  const estado = async (email = EMAIL) => {
    const [u] = await sql<{ horas: number | null }[]>`SELECT round(extract(epoch FROM senha_provisoria_expira_em - now()) / 3600)::int AS horas FROM usuario WHERE email = ${email}`;
    return u?.horas;
  };

  it("trocar-senha: provisória com prazo, ou definitiva; derruba as sessões e nunca escreve a senha", async () => {
    const aberta = await entrar();
    const gerada = "abcd-efgh-jkmn-2345";
    const r = await rodar("trocar-senha.ts", [EMAIL, "Esqueceu", "--provisoria"], gerada, { SENHA_PROVISORIA_HORAS: "5" });
    expect(r.codigo, r.saida).toBe(0);
    expect(r.saida).not.toContain(gerada);
    expect(await estado()).toBe(5);
    expect((await renovar(aberta)).statusCode).toBe(401);
    // Sessão velha não pode trocar a provisória nova.
    expect((await criar(aberta.json().accessToken)).statusCode).toBe(401);
    expect((await entrar(gerada)).json().usuario.senhaProvisoria).toBe(true);

    expect((await rodar("trocar-senha.ts", [EMAIL, "Esqueceu", "--outra"], gerada)).codigo).toBe(1);
    expect((await rodar("trocar-senha.ts", [EMAIL, "Definitiva"], NOVA)).codigo).toBe(0);
    expect(await estado()).toBeNull();
  }, 30_000);

  it("seed: provisória em produção, normal no desenvolvimento", async () => {
    const dono = (email: string) => ({ SEED_DONO_NOME: "Dono", SEED_DONO_EMAIL: email, SEED_DONO_SENHA: NOVA });
    const segredos = { JWT_ACCESS_SECRET: "0123456789abcdef0123456789abcdef", JWT_REFRESH_SECRET: "fedcba9876543210fedcba9876543210" };
    // Em produção a senha de banco "teste-..." seria recusada: o banco descartável precisa ter outra.
    const prod = await rodar("seed.ts", [], "", { ...dono("prod@teste.local"), ...segredos, NODE_ENV: "production" });
    expect(prod.codigo, prod.saida).toBe(0);
    expect(await estado("prod@teste.local")).toBe(72);
    expect((await rodar("seed.ts", [], "", { ...dono("dev@teste.local"), NODE_ENV: "development" })).codigo).toBe(0);
    expect(await estado("dev@teste.local")).toBeNull();
  }, 30_000);
});
