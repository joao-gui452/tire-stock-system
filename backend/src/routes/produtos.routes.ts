import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { motivoSchema, movimentoSchema, produtoFiltroSchema, produtoInputSchema, produtoPatchSchema, produtoSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { atualizarProduto, criarProduto, desativarProduto, listarProdutos, obterProduto } from "../services/produto.service.js";
import { listarMovimentos } from "../services/estoque.service.js";

const idParams = z.object({ id: z.string().uuid() });

export default async function produtosRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get("/produtos", { preHandler: exigirUsuario, schema: { querystring: produtoFiltroSchema, response: { 200: z.array(produtoSchema) } } },
    async (request) => listarProdutos(request.query));

  r.get("/produtos/:id", { preHandler: exigirUsuario, schema: { params: idParams, response: { 200: produtoSchema } } },
    async (request) => obterProduto(request.params.id));

  r.post("/produtos", { preHandler: exigirDono, schema: { body: produtoInputSchema, response: { 201: produtoSchema } } },
    async (request, reply) => reply.status(201).send(await criarProduto(request.body, request.usuario!.id)));

  r.patch("/produtos/:id", { preHandler: exigirDono, schema: { params: idParams, body: produtoPatchSchema, response: { 200: produtoSchema } } },
    async (request) => atualizarProduto(request.params.id, request.body, request.usuario!.id));

  r.delete("/produtos/:id", { preHandler: exigirDono, schema: { params: idParams, body: z.object({ motivo: motivoSchema }) } },
    async (request, reply) => {
      await desativarProduto(request.params.id, request.body.motivo, request.usuario!.id);
      return reply.status(204).send();
    });

  r.get("/produtos/:id/movimentos", { preHandler: exigirUsuario, schema: { params: idParams, response: { 200: z.array(movimentoSchema) } } },
    async (request) => listarMovimentos(request.params.id));
}
