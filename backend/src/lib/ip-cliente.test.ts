import { afterEach, describe, expect, it, vi } from "vitest";
import { criarVerificadorDeProxy, lerRede } from "./ip-cliente.js";

const LIMITE = 5; // padrão de RATE_LIMIT_LOGIN_MAX
const PROXY = "172.18.0.5";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function servidorCom(ambiente: Record<string, string>) {
  for (const [k, v] of Object.entries(ambiente)) vi.stubEnv(k, v);
  vi.resetModules();
  const { buildServer } = await import("../server.js");
  return buildServer();
}

/** Corpo inválido de propósito: o limite conta antes da validação, então não precisa de banco. */
async function tentarLogin(app: Awaited<ReturnType<typeof servidorCom>>, conexao: string, headers: Record<string, string>): Promise<number> {
  const r = await app.inject({ method: "POST", url: "/api/v1/auth/login", remoteAddress: conexao, headers: { origin: "http://localhost:3000", ...headers }, payload: {} });
  return r.statusCode;
}

describe("limite de tentativas de login e IP forjado", () => {
  it("sem proxy configurado, trocar X-Forwarded-For não zera o limite", async () => {
    const app = await servidorCom({});
    for (let i = 0; i < LIMITE; i++) expect(await tentarLogin(app, "203.0.113.9", { "x-forwarded-for": `198.51.100.${i}` })).toBe(400);
    expect(await tentarLogin(app, "203.0.113.9", { "x-forwarded-for": "198.51.100.99" })).toBe(429);
    await app.close();
  });

  it("atrás do proxy, vale o IP que o proxy acrescentou, não o que o cliente escreveu antes", async () => {
    const app = await servidorCom({ PROXIES_CONFIAVEIS: "172.18.0.0/16" });
    for (let i = 0; i < LIMITE; i++) expect(await tentarLogin(app, PROXY, { "x-forwarded-for": `198.51.100.${i}, 203.0.113.9` })).toBe(400);
    expect(await tentarLogin(app, PROXY, { "x-forwarded-for": "198.51.100.99, 203.0.113.9" })).toBe(429);
    expect(await tentarLogin(app, PROXY, { "x-forwarded-for": "203.0.113.10" })).toBe(400); // outro cliente não é afetado
    await app.close();
  });

  it("com Cloudflare, separa clientes pelo cabeçalho da borda e ignora X-Forwarded-For", async () => {
    const app = await servidorCom({ PROXIES_CONFIAVEIS: "172.18.0.0/16", CABECALHO_IP_CLIENTE: "CF-Connecting-IP" });
    const h = (cliente: string, xff: string) => ({ "cf-connecting-ip": cliente, "x-forwarded-for": xff });
    for (let i = 0; i < LIMITE; i++) expect(await tentarLogin(app, PROXY, h("203.0.113.9", `198.51.100.${i}`))).toBe(400);
    expect(await tentarLogin(app, PROXY, h("203.0.113.9", "198.51.100.99"))).toBe(429);
    expect(await tentarLogin(app, PROXY, h("203.0.113.10", "172.18.0.1"))).toBe(400);
    await app.close();
  });

  it("cabeçalho da borda vindo de quem não é proxy confiável é ignorado", async () => {
    const app = await servidorCom({ PROXIES_CONFIAVEIS: "172.18.0.0/16", CABECALHO_IP_CLIENTE: "cf-connecting-ip" });
    for (let i = 0; i < LIMITE; i++) expect(await tentarLogin(app, "203.0.113.9", { "cf-connecting-ip": `198.51.100.${i}` })).toBe(400);
    expect(await tentarLogin(app, "203.0.113.9", { "cf-connecting-ip": "198.51.100.99" })).toBe(429);
    await app.close();
  });

  it("endereços IPv6 da mesma casa (/64) dividem o mesmo limite", async () => {
    const app = await servidorCom({ PROXIES_CONFIAVEIS: PROXY, CABECALHO_IP_CLIENTE: "cf-connecting-ip" });
    for (let i = 0; i < LIMITE; i++) expect(await tentarLogin(app, PROXY, { "cf-connecting-ip": `2001:db8:0:1::${i + 1}` })).toBe(400);
    expect(await tentarLogin(app, PROXY, { "cf-connecting-ip": "2001:db8:0:1:aaaa:bbbb:cccc:dddd" })).toBe(429);
    expect(await tentarLogin(app, PROXY, { "cf-connecting-ip": "2001:db8:0:2::1" })).toBe(400);
    await app.close();
  });
});

describe("lista de proxies confiáveis", () => {
  it("aceita IP e CIDR; recusa lixo e a internet inteira", () => {
    expect(lerRede("10.0.0.1")).toEqual({ endereco: "10.0.0.1", prefixo: 32, familia: "ipv4" });
    expect(lerRede("fd00::/8")).toEqual({ endereco: "fd00::", prefixo: 8, familia: "ipv6" });
    for (const ruim of ["true", "0.0.0.0/0", "::/0", "10.0.0.0/33", "10.0.0.0/", "10.0.0.0/8/8", "traefik"]) expect(lerRede(ruim), ruim).toBeNull();
  });

  it("reconhece IPv4 mapeado em IPv6", () => {
    const eh = criarVerificadorDeProxy([{ endereco: "172.18.0.0", prefixo: 16, familia: "ipv4" }]);
    expect(eh("::ffff:172.18.3.4")).toBe(true);
    expect(eh("::ffff:172.19.0.1")).toBe(false);
  });
});
