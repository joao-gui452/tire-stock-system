import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CompraPrevia, Produto } from "@borracharia/shared";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

describe.skipIf(!temBanco)("busca única com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  let token = "";

  const pedir = (method: "GET" | "POST", url: string, payload?: object) =>
    app.inject({ method, url: `/api/v1${url}`, headers: { origin: ORIGEM, authorization: `Bearer ${token}` }, ...(payload ? { payload } : {}) });
  const achar = async (q: string, resto = "") => {
    const r = await pedir("GET", `/produtos?q=${encodeURIComponent(q)}${resto}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json<Produto[]>().map((p) => p.nome);
  };

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    app = await (await import("../server.js")).buildServer();
    await limparBanco();
    await criarUsuario("dono@teste.local", "DONO");
    token = (await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email: "dono@teste.local", senha: SENHA_TESTE }, headers: { origin: ORIGEM }, remoteAddress: "10.8.0.1" })).json().accessToken;
    for (const dados of [
      { nome: "Pneu 175/70 R13 Teste", categoria: "Pneu" },
      { nome: "Pneu 1856514", categoria: "Pneu" },
      { nome: "Pneu Só Características", categoria: "Pneu", atributos: { largura: 175, perfil: 70, aro: 13 } },
      { nome: "Óleo 5W-30 sintético", categoria: "Óleo", codigo: "OL-1" },
      { nome: "Filtro de óleo", categoria: "Outros", codigo: "KX1757013B" },
    ]) expect((await pedir("POST", "/produtos", dados)).statusCode).toBe(201);
  });
  afterAll(async () => {
    await limparBanco();
    await app.close();
    await sql.end({ timeout: 2 });
  });

  it("GET /produtos acha pela medida em qualquer escrita, no nome ou nas características", async () => {
    for (const q of ["175/70 R13", "175 70 13", "175/70r13", "17570R13"]) expect(await achar(q), q).toEqual(["Pneu 175/70 R13 Teste", "Pneu Só Características"]);
    expect(await achar("185/65 r14")).toEqual(["Pneu 1856514"]);
    expect(await achar("17570")).toHaveLength(3); // pela metade também acha o código que contém os números
    expect(await achar("teste 1757013")).toEqual(["Pneu 175/70 R13 Teste"]);
  });
  it("sem acento, viscosidade e código, junto com os outros filtros", async () => {
    for (const q of ["oleo 5w30", "sintetico OLEO", "ol-1"]) expect(await achar(q), q).toEqual(["Óleo 5W-30 sintético"]);
    expect(await achar("oleo", "&categoria=Outros")).toEqual(["Filtro de óleo"]);
  });
  it("categoria completa a busca; O e zero, DOT e volume também valem na API", async () => {
    expect(await achar("pneu teste 175/70")).toEqual(["Pneu 175/70 R13 Teste"]);
    expect((await pedir("POST", "/produtos", { nome: "1956015 (titanio)", categoria: "Pneu", codigo: "WOB123" })).statusCode).toBe(201);
    expect((await pedir("POST", "/produtos", { nome: "Fluido DOT 4 300 ml", categoria: "Outros" })).statusCode).toBe(201);
    for (const q of ["pneu titanio", "w0b123", "pneu 195/60 r15"]) expect(await achar(q), q).toEqual(["1956015 (titanio)"]);
    for (const q of ["dot-4", "dot4 300ml"]) expect(await achar(q), q).toEqual(["Fluido DOT 4 300 ml"]);
  });
  it("texto com cara de SQL ou curinga é só texto", async () => {
    for (const q of ["%", "_", "' OR 1=1 --", "\\"]) expect(await achar(q), q).toEqual([]);
    expect(await achar("")).toHaveLength(7);
  });
  it("lista de compras: óleo resolve no óleo e nunca oferece filtro; medida das características conta", async () => {
    const r = await pedir("POST", "/compras/interpretar", { texto: "6x óleo 5w30\n4 pneu 185/65 r14\n2 pneu 175 70 13" });
    expect(r.statusCode, r.body).toBe(200);
    const { linhas } = r.json<CompraPrevia>();
    expect(linhas[0]).toMatchObject({ quantidade: 6, status: "RESOLVIDA", melhor: { nome: "Óleo 5W-30 sintético" }, alternativas: [] });
    expect(linhas[1]).toMatchObject({ quantidade: 4, melhor: { nome: "Pneu 1856514" } });
    expect([linhas[2]?.melhor, ...(linhas[2]?.alternativas ?? [])].map((c) => c?.nome).sort()).toEqual(["Pneu 175/70 R13 Teste", "Pneu Só Características"]);
  });
});
