import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { categoriaInputSchema, categoriaPatchSchema, categoriaSchema, motivoSchema } from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import { apagarCategoria, atualizarCategoria, criarCategoria, listarCategorias } from "../services/categoria.service.js";

const idParams = z.object({ id: z.string().uuid() });

export default async function categoriasRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // Funcionário também lista: a tela de produtos e a de vendas precisam das colunas.
  r.get("/categorias", { preParsing: exigirUsuario, schema: { response: { 200: z.array(categoriaSchema) } } }, async () => listarCategorias());

  r.post("/categorias", { preParsing: exigirDono, schema: { body: categoriaInputSchema, response: { 201: categoriaSchema } } },
    async (request, reply) => reply.status(201).send(await criarCategoria(request.body, request.usuario!.id)));

  r.patch("/categorias/:id", { preParsing: exigirDono, schema: { params: idParams, body: categoriaPatchSchema, response: { 200: categoriaSchema } } },
    async (request) => atualizarCategoria(request.params.id, request.body, request.usuario!.id));

  r.delete("/categorias/:id", { preParsing: exigirDono, schema: { params: idParams, body: z.object({ motivo: motivoSchema }) } },
    async (request, reply) => {
      await apagarCategoria(request.params.id, request.body.motivo, request.usuario!.id);
      return reply.status(204).send();
    });
}
