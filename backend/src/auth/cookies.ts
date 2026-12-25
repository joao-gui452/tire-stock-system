import type { FastifyReply, FastifyRequest } from "fastify";
import { emProducao, env } from "../config/env.js";

/**
 * Em produção os nomes levam o prefixo `__Host-`: o navegador só aceita o cookie com Secure, Path=/ e SEM
 * Domain. É o que impede outro subdomínio do mesmo domínio pai de plantar aqui uma sessão dele.
 * Efeito do Path=/: o cookie vai em todas as chamadas à API (e só à API; nunca ao site nem aos irmãos).
 * Em desenvolvimento não há https, então vale o nome simples.
 */
const PREFIXO = emProducao ? "__Host-" : "";
const SESSAO = `${PREFIXO}borracharia_sessao`;
const APARELHO = `${PREFIXO}borracharia_aparelho`;
const APARELHO_DIAS = 180;
const SEGUNDOS_POR_DIA = 86_400;

const BASE = { httpOnly: true, sameSite: "strict", secure: emProducao, path: "/" } as const;

export const lerSessao = (request: FastifyRequest): string | undefined => request.cookies[SESSAO];
export const lerAparelho = (request: FastifyRequest): string | undefined => request.cookies[APARELHO];
export const gravarSessao = (reply: FastifyReply, token: string): FastifyReply => reply.setCookie(SESSAO, token, { ...BASE, maxAge: env.REFRESH_TTL_DIAS * SEGUNDOS_POR_DIA });
export const apagarSessao = (reply: FastifyReply): FastifyReply => reply.clearCookie(SESSAO, BASE);
export const gravarAparelho = (reply: FastifyReply, valor: string): FastifyReply => reply.setCookie(APARELHO, valor, { ...BASE, maxAge: APARELHO_DIAS * SEGUNDOS_POR_DIA });
