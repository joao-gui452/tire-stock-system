import fp from "fastify-plugin";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Papel } from "@borracharia/shared";
import { sql } from "../lib/db.js";
import { ErroNaoAutenticado, ErroProibido } from "../lib/erros.js";
import { verificarAcesso } from "./jwt.js";
import { marcaDaSenha } from "./senha.js";

/**
 * Use em `preParsing`: roda depois do limite de requisições e ANTES de o servidor ler o corpo, então quem não
 * está logado não consegue fazê-lo processar 12 MB de JSON.
 *
 * O papel e o "ativo" vêm do banco a cada chamada, não do token: usuário desativado, rebaixado ou com a
 * senha trocada perde o acesso na hora, sem esperar o token vencer.
 */
export const exigirUsuario = async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
  const cab = request.headers.authorization;
  if (!cab?.startsWith("Bearer ")) throw new ErroNaoAutenticado();
  const p = verificarAcesso(cab.slice(7));
  const [u] = await sql<{ id: string; nome: string; papel: Papel; senhaHash: string }[]>`
    SELECT id, nome, papel, senha_hash FROM usuario WHERE id = ${p.sub} AND ativo
  `;
  if (!u || marcaDaSenha(u.senhaHash) !== p.marca) throw new ErroNaoAutenticado("Sessão encerrada");
  request.usuario = { id: u.id, nome: u.nome, papel: u.papel };
};

export const exigirDono = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  await exigirUsuario(request, reply);
  if (request.usuario?.papel !== ("DONO" satisfies Papel)) throw new ErroProibido("Apenas o dono pode fazer isto");
};

export default fp(async (app) => {
  app.decorateRequest("usuario", null);
});
