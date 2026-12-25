import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { comprarRespostaSchema, descontosRespostaSchema, giroRespostaSchema, margemRespostaSchema, periodoQuerySchema, resumoRespostaSchema } from "@borracharia/shared";
import { exigirDono } from "../auth/plugin.js";
import { descontos, giro, margem, resumo, sugestoesDeCompra } from "../services/analises.service.js";

/** Só o dono: as análises expõem custo, lucro e margem. */
export default async function analisesRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get("/analises/comprar", { preHandler: exigirDono, schema: { response: { 200: comprarRespostaSchema } } },
    async () => sugestoesDeCompra());

  r.get("/analises/margem", { preHandler: exigirDono, schema: { querystring: periodoQuerySchema, response: { 200: margemRespostaSchema } } },
    async (request) => margem(request.query));

  r.get("/analises/giro", { preHandler: exigirDono, schema: { querystring: periodoQuerySchema, response: { 200: giroRespostaSchema } } },
    async (request) => giro(request.query));

  r.get("/analises/resumo", { preHandler: exigirDono, schema: { querystring: periodoQuerySchema, response: { 200: resumoRespostaSchema } } },
    async (request) => resumo(request.query));

  r.get("/analises/descontos", { preHandler: exigirDono, schema: { querystring: periodoQuerySchema, response: { 200: descontosRespostaSchema } } },
    async (request) => descontos(request.query));
}
