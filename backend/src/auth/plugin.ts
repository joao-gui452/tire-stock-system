import fp from "fastify-plugin";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Papel } from "@borracharia/shared";
import { ErroNaoAutenticado, ErroProibido } from "../lib/erros.js";
import { verificarAcesso } from "./jwt.js";

export const exigirUsuario = async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
  const cab = request.headers.authorization;
  if (!cab?.startsWith("Bearer ")) throw new ErroNaoAutenticado();
  const p = verificarAcesso(cab.slice(7));
  request.usuario = { id: p.sub, nome: p.nome, papel: p.papel };
};

export const exigirDono = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  await exigirUsuario(request, reply);
  if (request.usuario?.papel !== ("DONO" satisfies Papel)) throw new ErroProibido("Apenas o dono pode fazer isto");
};

export default fp(async (app) => {
  app.decorateRequest("usuario", null);
});
