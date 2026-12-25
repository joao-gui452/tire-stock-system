import pino from "pino";
import { env } from "../config/env.js";

/**
 * O log não guarda credencial nem dado pessoal:
 *  - da URL só fica o caminho (a busca de clientes leva nome e telefone em `?q=`);
 *  - dos erros do Postgres saem os campos que repetem os dados da linha recusada.
 */
export const opcoesDoLogger = {
  redact: {
    paths: [
      "req.headers.authorization", "req.headers.cookie", "*.senha", "*.senhaHash",
      "err.detail", "err.where", "err.query", "err.parameters", "err.args",
    ],
    censor: "[REDACTED]",
  },
  serializers: {
    req: (r: { method?: string; url?: string; ip?: string }) => ({ method: r.method, url: r.url?.split("?")[0], ip: r.ip }),
  },
} satisfies pino.LoggerOptions;

export const logger = pino({
  ...opcoesDoLogger,
  level: env.NODE_ENV === "test" ? "silent" : env.NODE_ENV === "production" ? "info" : "debug",
  ...(env.NODE_ENV === "development" ? { transport: { target: "pino-pretty" } } : {}),
});
