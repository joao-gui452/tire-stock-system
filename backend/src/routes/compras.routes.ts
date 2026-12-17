import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { compraConfirmarSchema, compraInterpretarSchema, compraPreviaSchema, compraResumoSchema, compraSchema } from "@borracharia/shared";
import { exigirUsuario } from "../auth/plugin.js";
import { confirmarCompra, interpretarCompra, listarCompras, obterCompra } from "../services/compras.service.js";

export default async function comprasRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // Prévia: não grava nada.
  r.post("/compras/interpretar", { preHandler: exigirUsuario, schema: { body: compraInterpretarSchema, response: { 200: compraPreviaSchema } } },
    async (request) => interpretarCompra(request.body.texto));

  r.post("/compras/confirmar", { preHandler: exigirUsuario, schema: { body: compraConfirmarSchema, response: { 201: compraSchema } } },
    async (request, reply) => reply.status(201).send(await confirmarCompra(request.body, request.usuario!)));

  r.get("/compras", { preHandler: exigirUsuario, schema: { response: { 200: z.array(compraResumoSchema) } } }, async () => listarCompras());

  r.get("/compras/:id", { preHandler: exigirUsuario, schema: { params: z.object({ id: z.string().uuid() }), response: { 200: compraSchema } } },
    async (request) => obterCompra(request.params.id));
}
