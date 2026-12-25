import fp from "fastify-plugin";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Papel } from "@borracharia/shared";
import { sql } from "../lib/db.js";
import { ErroNaoAutenticado, ErroProibido } from "../lib/erros.js";
import { verificarAcesso } from "./jwt.js";
import { estadoDaSenha, type UsuarioDaSessao } from "./refresh-token.js";
import { marcaDaSenha } from "./senha.js";
import { erroSenhaExpirada, erroSenhaProvisoria } from "./senha-provisoria.js";

/**
 * Só confere o login. Aceita quem ainda está com a senha provisória, então serve APENAS para as rotas do primeiro
 * acesso (ver os próprios dados e criar a senha). Todas as outras usam `exigirUsuario` ou `exigirDono`.
 *
 * Use em `preParsing`: roda depois do limite de requisições e ANTES de o servidor ler o corpo, então quem não
 * está logado não consegue fazê-lo processar 12 MB de JSON.
 *
 * O papel e o "ativo" vêm do banco a cada chamada, não do token: usuário desativado, rebaixado ou com a
 * senha trocada perde o acesso na hora, sem esperar o token vencer.
 */
export const exigirLogin = async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
  const cab = request.headers.authorization;
  if (!cab?.startsWith("Bearer ")) throw new ErroNaoAutenticado();
  const p = verificarAcesso(cab.slice(7));
  const [u] = await sql<UsuarioDaSessao[]>`
    SELECT id, nome, email, papel, senha_hash, ${estadoDaSenha()} FROM usuario WHERE id = ${p.sub} AND ativo
  `;
  if (!u || marcaDaSenha(u.senhaHash) !== p.marca) throw new ErroNaoAutenticado("Sessão encerrada");
  if (u.senhaExpirada) throw erroSenhaExpirada();
  request.usuario = { id: u.id, nome: u.nome, papel: u.papel, senhaProvisoria: u.senhaProvisoria, marcaDaSenha: p.marca };
};

/** O gancho padrão das rotas protegidas: login feito e senha definitiva já criada. */
export const exigirUsuario = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  await exigirLogin(request, reply);
  if (request.usuario?.senhaProvisoria !== false) throw erroSenhaProvisoria();
};

export const exigirDono = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  await exigirUsuario(request, reply);
  if (request.usuario?.papel !== ("DONO" satisfies Papel)) throw new ErroProibido("Apenas o dono pode fazer isto");
};

export default fp(async (app) => {
  app.decorateRequest("usuario", null);
});
