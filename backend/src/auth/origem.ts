import type { FastifyRequest } from "fastify";
import { env } from "../config/env.js";
import { ErroProibido } from "../lib/erros.js";

const SO_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * O domínio pai é dividido com outro sistema. Para o navegador, uma página de outro subdomínio é "same-site":
 * o SameSite=Strict NÃO segura o cookie de sessão. Quem segura é a conferência exata do Origin, que o navegador
 * envia em todo POST/PUT/PATCH/DELETE e que a página não consegue alterar.
 */
function origemRecusada(request: FastifyRequest, exigir: boolean): boolean {
  if (SO_LEITURA.has(request.method)) return false;
  const origem = request.headers.origin;
  return origem === undefined ? exigir : !env.CORS_ORIGINS.includes(origem);
}

/** Todas as rotas: se veio Origin, tem de ser o nosso site. Sem Origin não é navegador, e o token Bearer decide. */
export async function conferirOrigem(request: FastifyRequest): Promise<void> {
  if (origemRecusada(request, false)) throw new ErroProibido("Origem não permitida");
}

/** Rotas que valem pelo cookie (login, refresh, logout): o Origin é obrigatório. */
export async function exigirOrigem(request: FastifyRequest): Promise<void> {
  if (origemRecusada(request, true)) throw new ErroProibido("Origem não permitida");
}
