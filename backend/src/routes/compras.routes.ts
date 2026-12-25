import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { compraConfirmarSchema, compraInterpretarSchema, compraPreviaSchema, compraResumoSchema, compraSchema } from "@borracharia/shared";
import { exigirUsuario } from "../auth/plugin.js";
import { exigirSemCusto, verCompra, verCompraResumo, verPrevia } from "../auth/visao.js";
import { confirmarCompra, interpretarCompra, listarCompras, obterCompra } from "../services/compras.service.js";

export default async function comprasRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // Prévia: não grava nada.
  r.post("/compras/interpretar", { preParsing: exigirUsuario, schema: { body: compraInterpretarSchema, response: { 200: compraPreviaSchema } } },
    async (request) => verPrevia(request.usuario, await interpretarCompra(request.body.texto)));

  r.post("/compras/confirmar", { preParsing: exigirUsuario, schema: { body: compraConfirmarSchema, response: { 201: compraSchema } } },
    async (request, reply) => {
      exigirSemCusto(request.usuario, request.body.itens);
      return reply.status(201).send(verCompra(request.usuario, await confirmarCompra(request.body, request.usuario!)));
    });

  r.get("/compras", { preParsing: exigirUsuario, schema: { response: { 200: z.array(compraResumoSchema) } } }, async (request) => (await listarCompras()).map((c) => verCompraResumo(request.usuario, c)));

  r.get("/compras/:id", { preParsing: exigirUsuario, schema: { params: z.object({ id: z.string().uuid() }), response: { 200: compraSchema } } },
    async (request) => verCompra(request.usuario, await obterCompra(request.params.id)));
}
