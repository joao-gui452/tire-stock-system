import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { itemNotaPatchSchema, NFE_MAX_ITENS, notaImportarSchema, notaMotivoSchema, notaPatchSchema, notaResumoSchema, notaSchema, sugestoesItemNotaSchema } from "@borracharia/shared";
import { exigirDono } from "../auth/plugin.js";
import { env } from "../config/env.js";
import {
  atualizarItemNota, atualizarNota, confirmarNota, descartarNota, erroArquivoGrande, importarNota, listarNotas, obterNota, sugestoesDoItem,
} from "../services/notas-fiscais.service.js";

const idSchema = z.object({ id: z.string().uuid() });
const itemSchema = idSchema.extend({ n: z.coerce.number().int().min(1).max(NFE_MAX_ITENS) });

/** Notas mostram custo e fornecedor: tudo aqui é só do DONO. */
export default async function notasFiscaisRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post("/notas-fiscais", {
    // onRequest: quem não é dono é barrado ANTES de o servidor ler o corpo grande.
    onRequest: exigirDono,
    // O XML vai dentro de um JSON: aspas e quebras de linha dobram de tamanho no pior caso comum.
    bodyLimit: env.NFE_XML_MAX_KB * 1024 * 2 + 1024,
    errorHandler: (err) => { throw (err as { code?: string }).code === "FST_ERR_CTP_BODY_TOO_LARGE" ? erroArquivoGrande() : err; },
    schema: { body: notaImportarSchema, response: { 201: notaSchema } },
  }, async (request, reply) => reply.status(201).send(await importarNota(request.body.xml, request.usuario!)));

  r.get("/notas-fiscais", { preHandler: exigirDono, schema: { response: { 200: z.array(notaResumoSchema) } } }, async () => listarNotas());

  r.get("/notas-fiscais/:id", { preHandler: exigirDono, schema: { params: idSchema, response: { 200: notaSchema } } },
    async (request) => obterNota(request.params.id));

  r.patch("/notas-fiscais/:id", { preHandler: exigirDono, schema: { params: idSchema, body: notaPatchSchema, response: { 200: notaSchema } } },
    async (request) => atualizarNota(request.params.id, request.body));

  r.get("/notas-fiscais/:id/itens/:n/sugestoes", { preHandler: exigirDono, schema: { params: itemSchema, response: { 200: sugestoesItemNotaSchema } } },
    async (request) => sugestoesDoItem(request.params.id, request.params.n));

  r.patch("/notas-fiscais/:id/itens/:n", { preHandler: exigirDono, schema: { params: itemSchema, body: itemNotaPatchSchema, response: { 200: notaSchema } } },
    async (request) => atualizarItemNota(request.params.id, request.params.n, request.body));

  r.post("/notas-fiscais/:id/confirmar", { preHandler: exigirDono, schema: { params: idSchema, body: notaMotivoSchema, response: { 200: notaSchema } } },
    async (request) => confirmarNota(request.params.id, request.body.motivo, request.usuario!));

  r.post("/notas-fiscais/:id/descartar", { preHandler: exigirDono, schema: { params: idSchema, body: notaMotivoSchema, response: { 200: notaSchema } } },
    async (request) => descartarNota(request.params.id, request.body.motivo, request.usuario!));
}
