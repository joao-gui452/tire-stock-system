import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { motivoSchema, movimentoSchema, produtoFiltroSchema, produtoInputSchema, produtoLoteRespostaSchema, produtoLoteSchema, produtoPatchSchema, produtoSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { verMovimento, verProduto } from "../auth/visao.js";
import { atualizarProduto, atualizarProdutosEmLote, criarProduto, desativarProduto, listarProdutos, obterProduto } from "../services/produto.service.js";
import { listarMovimentos } from "../services/estoque.service.js";

/** 200 produtos com vários atributos de texto passam do limite comum. */
const LOTE_CORPO_MAXIMO = 512 * 1024;

const idParams = z.object({ id: z.string().uuid() });

export default async function produtosRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get("/produtos", { preParsing: exigirUsuario, schema: { querystring: produtoFiltroSchema, response: { 200: z.array(produtoSchema) } } },
    async (request) => (await listarProdutos(request.query)).map((p) => verProduto(request.usuario, p)));

  r.get("/produtos/:id", { preParsing: exigirUsuario, schema: { params: idParams, response: { 200: produtoSchema } } },
    async (request) => verProduto(request.usuario, await obterProduto(request.params.id)));

  r.post("/produtos", { preParsing: exigirDono, schema: { body: produtoInputSchema, response: { 201: produtoSchema } } },
    async (request, reply) => reply.status(201).send(await criarProduto(request.body, request.usuario!.id)));

  r.patch("/produtos/lote", { preParsing: exigirDono, bodyLimit: LOTE_CORPO_MAXIMO, schema: { body: produtoLoteSchema, response: { 200: produtoLoteRespostaSchema } } },
    async (request) => atualizarProdutosEmLote(request.body, request.usuario!.id));

  r.patch("/produtos/:id", { preParsing: exigirDono, schema: { params: idParams, body: produtoPatchSchema, response: { 200: produtoSchema } } },
    async (request) => atualizarProduto(request.params.id, request.body, request.usuario!.id));

  r.delete("/produtos/:id", { preParsing: exigirDono, schema: { params: idParams, body: z.object({ motivo: motivoSchema }) } },
    async (request, reply) => {
      await desativarProduto(request.params.id, request.body.motivo, request.usuario!.id);
      return reply.status(204).send();
    });

  r.get("/produtos/:id/movimentos", { preParsing: exigirUsuario, schema: { params: idParams, response: { 200: z.array(movimentoSchema) } } },
    async (request) => (await listarMovimentos(request.params.id)).map((m) => verMovimento(request.usuario, m)));
}
