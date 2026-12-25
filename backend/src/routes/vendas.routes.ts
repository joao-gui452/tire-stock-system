import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { cancelarVendaSchema, vendaFiltroSchema, vendaInputSchema, vendaResumoSchema, vendaSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { verVenda, verVendaResumo } from "../auth/visao.js";
import { cancelarVenda, criarVenda, listarVendas, obterVenda } from "../services/vendas.service.js";

const idParams = z.object({ id: z.string().uuid() });

export default async function vendasRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post("/vendas", { preParsing: exigirUsuario, schema: { body: vendaInputSchema, response: { 201: vendaSchema } } },
    async (request, reply) => reply.status(201).send(verVenda(request.usuario, await criarVenda(request.body, request.usuario!.id))));

  r.get("/vendas", { preParsing: exigirUsuario, schema: { querystring: vendaFiltroSchema, response: { 200: z.array(vendaResumoSchema) } } },
    async (request) => (await listarVendas(request.query)).map((v) => verVendaResumo(request.usuario, v)));

  r.get("/vendas/:id", { preParsing: exigirUsuario, schema: { params: idParams, response: { 200: vendaSchema } } },
    async (request) => verVenda(request.usuario, await obterVenda(request.params.id)));

  r.post("/vendas/:id/cancelar", { preParsing: exigirDono, schema: { params: idParams, body: cancelarVendaSchema, response: { 200: vendaSchema } } },
    async (request) => cancelarVenda(request.params.id, request.body, request.usuario!.id));
}
