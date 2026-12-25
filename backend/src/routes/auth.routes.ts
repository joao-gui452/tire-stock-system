import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { loginRespostaSchema, loginSchema, primeiraSenhaSchema, usuarioSessaoSchema, type LoginResposta } from "@borracharia/shared";
import { env } from "../config/env.js";
import { sql } from "../lib/db.js";
import { ErroAplicacao, ErroNaoAutenticado } from "../lib/erros.js";
import { apagarSessao, gravarAparelho, gravarSessao, lerAparelho, lerSessao } from "../auth/cookies.js";
import { assinarAcesso } from "../auth/jwt.js";
import { chaveDeTentativa, criarLimiteDeFalhas, emitirAparelho } from "../auth/limite-login.js";
import { exigirOrigem } from "../auth/origem.js";
import { exigirLogin } from "../auth/plugin.js";
import { conferirSenha, HASH_FALSO, marcaDaSenha } from "../auth/senha.js";
import { abrirPrimeiroRefresh, estadoDaSenha, revogarRefresh, rotacionarRefresh, type UsuarioDaSessao } from "../auth/refresh-token.js";
import { criarSenhaDefinitiva, erroSenhaExpirada } from "../auth/senha-provisoria.js";

export default async function authRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  app.addHook("onRequest", exigirOrigem);

  const tentativas = criarLimiteDeFalhas({ max: env.LOGIN_CONTA_MAX_FALHAS, janelaMs: env.LOGIN_CONTA_JANELA_MINUTOS * 60_000 });

  function abrirSessao(u: UsuarioDaSessao, refresh: string, reply: FastifyReply): LoginResposta {
    gravarSessao(reply, refresh);
    return {
      accessToken: assinarAcesso({ sub: u.id, papel: u.papel, nome: u.nome, marca: marcaDaSenha(u.senhaHash) }),
      usuario: { id: u.id, nome: u.nome, email: u.email, papel: u.papel, senhaProvisoria: u.senhaProvisoria },
    };
  }

  r.post(
    "/auth/login",
    {
      schema: { body: loginSchema, response: { 200: loginRespostaSchema } },
      config: { rateLimit: { max: env.RATE_LIMIT_LOGIN_MAX, timeWindow: env.RATE_LIMIT_LOGIN_WINDOW } },
    },
    async (request, reply) => {
      const { email, senha } = request.body;
      const chave = chaveDeTentativa(lerAparelho(request), email, env.JWT_REFRESH_SECRET);
      // Mesma resposta exista a conta ou não, e mesmo com a senha certa: o bloqueio não revela nada.
      if (!tentativas.reservar(chave)) {
        throw new ErroAplicacao("MUITAS_REQUISICOES", `Muitas tentativas de entrada. Aguarde ${env.LOGIN_CONTA_JANELA_MINUTOS} minutos ou use um aparelho que já entrou antes.`, 429);
      }
      const [u] = await sql<(UsuarioDaSessao & { ativo: boolean })[]>`SELECT id, nome, email, papel, senha_hash, ativo, ${estadoDaSenha()} FROM usuario WHERE email = ${email}`;
      const ok = await conferirSenha(senha, u?.senhaHash ?? HASH_FALSO);
      if (!u || !u.ativo || !ok) throw new ErroNaoAutenticado("E-mail ou senha inválidos");
      tentativas.limpar(chave);
      if (u.senhaExpirada) throw erroSenhaExpirada(); // só quem acertou a senha fica sabendo
      const refresh = await abrirPrimeiroRefresh(u);
      if (!refresh) throw new ErroNaoAutenticado("E-mail ou senha inválidos");
      const anterior = lerSessao(request);
      if (anterior) await revogarRefresh(anterior); // o cookie vai ser substituído: a sessão antiga ficaria órfã
      gravarAparelho(reply, emitirAparelho(email, env.JWT_REFRESH_SECRET));
      return abrirSessao(u, refresh, reply);
    },
  );

  r.post("/auth/refresh", { schema: { response: { 200: loginRespostaSchema } } }, async (request, reply) => {
    const token = lerSessao(request);
    if (!token) throw new ErroNaoAutenticado("Sem sessão");
    const nova = await rotacionarRefresh(token);
    if (!nova) {
      apagarSessao(reply);
      throw new ErroNaoAutenticado("Sessão expirada");
    }
    return abrirSessao(nova.usuario, nova.token, reply);
  });

  r.post("/auth/logout", async (request, reply) => {
    const token = lerSessao(request);
    if (token) await revogarRefresh(token);
    apagarSessao(reply);
    return reply.status(204).send();
  });

  r.post(
    "/auth/primeira-senha",
    {
      preParsing: exigirLogin,
      schema: { body: primeiraSenhaSchema, response: { 200: loginRespostaSchema } },
      config: { rateLimit: { max: env.RATE_LIMIT_LOGIN_MAX, timeWindow: env.RATE_LIMIT_LOGIN_WINDOW } },
    },
    async (request, reply) => {
      const { id, marcaDaSenha: marca } = request.usuario!; // preenchido por exigirLogin
      const chave = `primeira-senha:${id}`;
      if (!tentativas.reservar(chave)) throw new ErroAplicacao("MUITAS_REQUISICOES", `Muitas tentativas. Aguarde ${env.LOGIN_CONTA_JANELA_MINUTOS} minutos.`, 429);
      const nova = await criarSenhaDefinitiva(id, marca, request.body.senha);
      tentativas.limpar(chave);
      return abrirSessao(nova.usuario, nova.token, reply);
    },
  );

  r.get("/auth/eu", { preParsing: exigirLogin, schema: { response: { 200: usuarioSessaoSchema } } }, async (request) => {
    const [u] = await sql<UsuarioDaSessao[]>`SELECT id, nome, email, papel, ${estadoDaSenha()} FROM usuario WHERE id = ${request.usuario!.id}`;
    if (!u) throw new ErroNaoAutenticado("Sessão encerrada");
    return u;
  });
}
