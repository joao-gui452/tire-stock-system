import pino from "pino";
import { describe, expect, it } from "vitest";
import { opcoesDoLogger } from "./logger.js";

describe("logger", () => {
  it("não grava busca, credencial nem os dados da linha recusada pelo banco", () => {
    const linhas: string[] = [];
    const log = pino(opcoesDoLogger, { write: (l: string) => void linhas.push(l) });
    log.info({ req: { method: "GET", url: "/api/v1/clientes?q=Maria%2099999", ip: "10.0.0.1", headers: { cookie: "segredo" } } }, "pedido");
    log.info({ corpo: { senha: "segredo" } }, "corpo");
    log.error({ err: Object.assign(new Error("violates check"), { detail: "Failing row contains (segredo)", parameters: ["segredo"], code: "23514" }) }, "erro");
    const tudo = linhas.join("");
    expect(tudo).not.toMatch(/Maria|segredo/);
    expect(tudo).toContain("/api/v1/clientes");
    expect(tudo).toContain("23514"); // o que ajuda a investigar continua
  });
});
