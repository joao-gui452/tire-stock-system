import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { cancelarVendaSchema, vendaFiltroSchema, vendaInputSchema, vendaResumoSchema, vendaSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { cancelarVenda, criarVenda, listarVendas, obterVenda } from "../services/vendas.service.js";

const idParams = z.object({ id: z.string().uuid() });

export default async function vendasRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post("/vendas", { preHandler: exigirUsuario, schema: { body: vendaInputSchema, response: { 201: vendaSchema } } },
    async (request, reply) => reply.status(201).send(await criarVenda(request.body, request.usuario!.id)));

  r.get("/vendas", { preHandler: exigirUsuario, schema: { querystring: vendaFiltroSchema, response: { 200: z.array(vendaResumoSchema) } } },
    async (request) => listarVendas(request.query));

  r.get("/vendas/:id", { preHandler: exigirUsuario, schema: { params: idParams, response: { 200: vendaSchema } } },
    async (request) => obterVenda(request.params.id));

  r.post("/vendas/:id/cancelar", { preHandler: exigirDono, schema: { params: idParams, body: cancelarVendaSchema, response: { 200: vendaSchema } } },
    async (request) => cancelarVenda(request.params.id, request.body, request.usuario!.id));
}
