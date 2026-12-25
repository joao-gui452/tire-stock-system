import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { problemasDeProducao, SENHA_EXEMPLO, type ConfiguracaoSensivel } from "./exemplos.js";

const exemplo = Object.fromEntries(
  readFileSync(new URL("../../../.env.example", import.meta.url), "utf8").split("\n").flatMap((l) => {
    const m = /^([A-Z_]+)=(.*)$/.exec(l);
    return m?.[1] ? [[m[1], m[2] ?? ""]] : [];
  }),
);
const boa: ConfiguracaoSensivel = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://u:0f3a9c51e7b24d68@db:5432/x",
  JWT_ACCESS_SECRET: "0123456789abcdef0123456789abcdef",
  JWT_REFRESH_SECRET: "fedcba9876543210fedcba9876543210",
};
const variaveis = (e: ConfiguracaoSensivel) => problemasDeProducao(e).map((p) => p.variavel);

describe("problemasDeProducao", () => {
  it("aceita segredos gerados", () => expect(variaveis(boa)).toEqual([]));

  it("recusa em produção os valores do .env.example, e só em produção", () => {
    const doRepositorio = { ...boa, DATABASE_URL: exemplo["DATABASE_URL"] ?? "", JWT_ACCESS_SECRET: exemplo["JWT_ACCESS_SECRET"] ?? "", JWT_REFRESH_SECRET: exemplo["JWT_REFRESH_SECRET"] ?? "" };
    expect(variaveis(doRepositorio)).toEqual(["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "DATABASE_URL"]);
    expect(variaveis({ ...doRepositorio, NODE_ENV: "development" })).toEqual([]);
  });

  it("recusa segredo repetitivo e segredos iguais, sem mostrar o valor", () => {
    expect(variaveis({ ...boa, JWT_ACCESS_SECRET: "ab".repeat(20) })).toEqual(["JWT_ACCESS_SECRET"]);
    const iguais = problemasDeProducao({ ...boa, JWT_REFRESH_SECRET: boa.JWT_ACCESS_SECRET });
    expect(iguais.map((p) => p.variavel)).toEqual(["JWT_REFRESH_SECRET"]);
    expect(JSON.stringify(iguais)).not.toContain(boa.JWT_ACCESS_SECRET);
  });

  it("SENHA_EXEMPLO acompanha o .env.example", () => expect(exemplo["SEED_DONO_SENHA"]).toBe(SENHA_EXEMPLO));
});
