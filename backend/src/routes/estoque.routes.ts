import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { movimentoLoteSchema } from "@borracharia/shared";
import { exigirUsuario } from "../auth/plugin.js";
import { registrarLote } from "../services/estoque.service.js";

export default async function estoqueRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // Um lote com UM item cobre o lançamento avulso; N itens = base da lista de compras.
  r.post("/estoque/movimentos", { preHandler: exigirUsuario, schema: { body: movimentoLoteSchema, response: { 201: z.object({ registrados: z.number() }) } } },
    async (request, reply) => reply.status(201).send(await registrarLote(request.body, request.usuario!.id)));
}
