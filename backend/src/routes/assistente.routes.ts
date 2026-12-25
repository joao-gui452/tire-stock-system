import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  STATUS_PROPOSTA,
  assistenteStatusSchema,
  mensagemInputSchema,
  mensagemRespostaSchema,
  propostaSchema,
  resumoDiarioSchema,
} from "@borracharia/shared";
import { exigirUsuario } from "../auth/plugin.js";
import { verificarAcesso } from "../auth/jwt.js";
import { env } from "../config/env.js";
import { chaveDoCliente } from "../lib/cliente.js";
import { ErroAplicacao } from "../lib/erros.js";
import type { ClienteIA } from "../assistente/cliente-ia.js";
import { consumoPostgres } from "../assistente/consumo.js";
import { conversasPostgres } from "../assistente/conversas.js";
import { depsAssistente, depsResumo, iaConfigurada } from "../assistente/deps.js";
import { conversar } from "../assistente/orquestrador.js";
import { confirmarProposta, listarPropostas, recusarProposta } from "../assistente/propostas.service.js";
import { gerarResumoDiario } from "../assistente/resumo-diario.js";
import type { UsuarioIA } from "../assistente/tipos.js";

const MOTIVO_INATIVO = "Assistente desligado: falta configurar ANTHROPIC_API_KEY no servidor.";

/** Limite por USUÁRIO (não por IP): vários funcionários dividem o mesmo IP da loja. */
function chaveRateLimit(req: FastifyRequest): string {
  const cab = req.headers.authorization;
  if (cab?.startsWith("Bearer ")) {
    try {
      return `usuario:${verificarAcesso(cab.slice(7)).sub}`;
    } catch {
      // token inválido: cai no IP e a autenticação recusa depois
    }
  }
  return `ip:${chaveDoCliente(req)}`;
}

const usuarioDe = (request: FastifyRequest): UsuarioIA => {
  if (!request.usuario) throw new ErroAplicacao("NAO_AUTENTICADO", "Não autenticado", 401);
  return request.usuario;
};

export interface OpcoesAssistente {
  /** Injetável em testes; padrão = cliente real se houver chave, senão null (inativo). */
  ia?: ClienteIA | null;
}

export default async function assistenteRoutes(app: FastifyInstance, opcoes: OpcoesAssistente = {}): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const ia = opcoes.ia === undefined ? iaConfigurada() : opcoes.ia;
  const idParams = z.object({ id: z.string().uuid() });

  r.get("/assistente/status", { preParsing: exigirUsuario, schema: { response: { 200: assistenteStatusSchema } } }, async () => ({
    ativo: ia !== null,
    motivo: ia === null ? MOTIVO_INATIVO : null,
    gastoHojeUsd: await consumoPostgres.gastoHojeUsd(),
    limiteDiarioUsd: env.ASSISTENTE_LIMITE_DIARIO_USD,
  }));

  r.post(
    "/assistente/mensagens",
    {
      preParsing: exigirUsuario,
      config: { rateLimit: { max: env.ASSISTENTE_RATE_MAX, timeWindow: env.ASSISTENTE_RATE_WINDOW, keyGenerator: chaveRateLimit } },
      bodyLimit: 12 * 1024 * 1024, // foto em base64
      schema: { body: mensagemInputSchema, response: { 200: mensagemRespostaSchema } },
    },
    async (request) => {
      if (ia === null) throw new ErroAplicacao("ASSISTENTE_INATIVO", MOTIVO_INATIVO, 503);
      return conversar(depsAssistente(ia), usuarioDe(request), request.body);
    },
  );

  r.get("/assistente/resumo-diario", { preParsing: exigirUsuario, schema: { response: { 200: resumoDiarioSchema } } }, async (request) =>
    gerarResumoDiario(depsResumo(ia), usuarioDe(request)),
  );

  r.get(
    "/assistente/conversas/:id/mensagens",
    {
      preParsing: exigirUsuario,
      schema: { params: idParams, response: { 200: z.array(z.object({ papel: z.enum(["user", "assistant"]), texto: z.string() })) } },
    },
    async (request) => {
      const id = await conversasPostgres.abrir(request.params.id, usuarioDe(request).id);
      return conversasPostgres.historico(id);
    },
  );

  r.get(
    "/assistente/propostas",
    {
      preParsing: exigirUsuario,
      schema: {
        querystring: z.object({ status: z.enum(STATUS_PROPOSTA).optional(), conversaId: z.string().uuid().optional() }),
        response: { 200: z.array(propostaSchema) },
      },
    },
    async (request) => listarPropostas(usuarioDe(request), request.query.status, request.query.conversaId),
  );

  r.post("/assistente/propostas/:id/confirmar", { preParsing: exigirUsuario, schema: { params: idParams, response: { 200: propostaSchema } } }, async (request) =>
    confirmarProposta(request.params.id, usuarioDe(request)),
  );

  r.post("/assistente/propostas/:id/recusar", { preParsing: exigirUsuario, schema: { params: idParams, response: { 200: propostaSchema } } }, async (request) =>
    recusarProposta(request.params.id, usuarioDe(request)),
  );
}
