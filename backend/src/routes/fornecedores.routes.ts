import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { fornecedorInputSchema, fornecedorSchema, motivoSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { atualizarFornecedor, criarFornecedor, listarFornecedores } from "../services/fornecedor.service.js";

export default async function fornecedoresRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get("/fornecedores", { preHandler: exigirUsuario, schema: { response: { 200: z.array(fornecedorSchema) } } }, async () => listarFornecedores());

  r.post("/fornecedores", { preHandler: exigirDono, schema: { body: fornecedorInputSchema, response: { 201: fornecedorSchema } } },
    async (request, reply) => reply.status(201).send(await criarFornecedor(request.body, request.usuario!.id)));

  r.put("/fornecedores/:id", {
    preHandler: exigirDono,
    schema: { params: z.object({ id: z.string().uuid() }), body: fornecedorInputSchema.extend({ motivo: motivoSchema }), response: { 200: fornecedorSchema } },
  }, async (request) => {
    const { motivo, ...dados } = request.body;
    return atualizarFornecedor(request.params.id, dados, motivo, request.usuario!.id);
  });
}
