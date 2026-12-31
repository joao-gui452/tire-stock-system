import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { desfazerJuncaoRespostaSchema, desfazerJuncaoSchema, juncaoProdutoSchema, juntarProdutosSchema, produtoSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { desfazerJuncao, juntarProdutos, obterJuncao } from "../services/juncao.service.js";

const idParams = z.object({ id: z.string().uuid() });

/** Juntar cadastros repetidos do mesmo produto. */
export default async function juncaoRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get("/produtos/:id/juncao", { preParsing: exigirUsuario, schema: { params: idParams, response: { 200: juncaoProdutoSchema } } },
    async (request) => obterJuncao(request.params.id));

  /** `:id` é o cadastro que FICA. */
  r.post("/produtos/:id/juntar", { preParsing: exigirDono, schema: { params: idParams, body: juntarProdutosSchema, response: { 200: produtoSchema } } },
    async (request) => juntarProdutos(request.params.id, request.body, request.usuario!.id));

  /** `:id` é o cadastro que tinha SAÍDO. */
  r.post("/produtos/:id/desfazer-juncao", { preParsing: exigirDono, schema: { params: idParams, body: desfazerJuncaoSchema, response: { 200: desfazerJuncaoRespostaSchema } } },
    async (request) => desfazerJuncao(request.params.id, request.body, request.usuario!.id));
}
