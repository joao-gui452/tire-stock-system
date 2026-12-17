import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { loginRespostaSchema, loginSchema, usuarioSessaoSchema, type Papel } from "@borracharia/shared";
import { env, emProducao } from "../config/env.js";
import { sql } from "../lib/db.js";
import { ErroNaoAutenticado } from "../lib/erros.js";
import { exigirUsuario } from "../auth/plugin.js";
import { assinarAcesso } from "../auth/jwt.js";
import { conferirSenha, HASH_FALSO } from "../auth/senha.js";
import { consumirRefresh, emitirRefresh, revogarRefresh } from "../auth/refresh-token.js";

const COOKIE = "refresh_token";

interface Usuario { id: string; nome: string; email: string; papel: Papel; senhaHash: string; ativo: boolean }

export default async function authRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  const opcoesCookie = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: emProducao,
    path: "/api/v1/auth",
    maxAge: env.REFRESH_TTL_DIAS * 86_400,
  };

  async function abrirSessao(u: Pick<Usuario, "id" | "nome" | "email" | "papel">, reply: import("fastify").FastifyReply) {
    reply.setCookie(COOKIE, await emitirRefresh(u.id), opcoesCookie);
    return { accessToken: assinarAcesso({ sub: u.id, papel: u.papel, nome: u.nome }), usuario: { id: u.id, nome: u.nome, email: u.email, papel: u.papel } };
  }

  r.post(
    "/auth/login",
    {
      schema: { body: loginSchema, response: { 200: loginRespostaSchema } },
      config: { rateLimit: { max: env.RATE_LIMIT_LOGIN_MAX, timeWindow: env.RATE_LIMIT_LOGIN_WINDOW } },
    },
    async (request, reply) => {
      const [u] = await sql<Usuario[]>`SELECT id, nome, email, papel, senha_hash, ativo FROM usuario WHERE email = ${request.body.email}`;
      const ok = await conferirSenha(request.body.senha, u?.senhaHash ?? HASH_FALSO);
      if (!u || !u.ativo || !ok) throw new ErroNaoAutenticado("E-mail ou senha inválidos");
      return abrirSessao(u, reply);
    },
  );

  r.post("/auth/refresh", { schema: { response: { 200: loginRespostaSchema } } }, async (request, reply) => {
    const token = request.cookies[COOKIE];
    if (!token) throw new ErroNaoAutenticado("Sem sessão");
    const usuarioId = await consumirRefresh(token);
    if (!usuarioId) {
      reply.clearCookie(COOKIE, { path: opcoesCookie.path });
      throw new ErroNaoAutenticado("Sessão expirada");
    }
    const [u] = await sql<Usuario[]>`SELECT id, nome, email, papel, senha_hash, ativo FROM usuario WHERE id = ${usuarioId}`;
    if (!u?.ativo) throw new ErroNaoAutenticado("Usuário inativo");
    return abrirSessao(u, reply);
  });

  r.post("/auth/logout", async (request, reply) => {
    const token = request.cookies[COOKIE];
    if (token) await revogarRefresh(token);
    reply.clearCookie(COOKIE, { path: opcoesCookie.path });
    return reply.status(204).send();
  });

  r.get("/auth/eu", { preHandler: exigirUsuario, schema: { response: { 200: usuarioSessaoSchema } } }, async (request) => {
    const [u] = await sql<Usuario[]>`SELECT id, nome, email, papel, senha_hash, ativo FROM usuario WHERE id = ${request.usuario!.id}`;
    if (!u?.ativo) throw new ErroNaoAutenticado("Usuário inativo");
    return { id: u.id, nome: u.nome, email: u.email, papel: u.papel };
  });
}
