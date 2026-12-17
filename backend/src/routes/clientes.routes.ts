import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  clienteDetalheSchema, clienteFiltroSchema, clienteInativoSchema, clienteInativosFiltroSchema, clienteInputSchema,
  clientePatchSchema, clienteResumoSchema, clienteSchema, desativarClienteSchema,
} from "@borracharia/shared";
import { exigirDono, exigirUsuario } from "../auth/plugin.js";
import {
  atualizarCliente, criarCliente, desativarCliente, listarClientes, listarInativos, obterClienteDetalhe,
} from "../services/cliente.service.js";

const idParams = z.object({ id: z.string().uuid() });

export default async function clientesRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get("/clientes", { preHandler: exigirUsuario, schema: { querystring: clienteFiltroSchema, response: { 200: z.array(clienteResumoSchema) } } },
    async (request) => listarClientes(request.query));

  r.get("/clientes/inativos", { preHandler: exigirUsuario, schema: { querystring: clienteInativosFiltroSchema, response: { 200: z.array(clienteInativoSchema) } } },
    async (request) => listarInativos(request.query.dias));

  r.get("/clientes/:id", { preHandler: exigirUsuario, schema: { params: idParams, response: { 200: clienteDetalheSchema } } },
    async (request) => obterClienteDetalhe(request.params.id));

  // Qualquer usuário cadastra (cliente rápido no balcão); editar e desativar são do dono.
  r.post("/clientes", { preHandler: exigirUsuario, schema: { body: clienteInputSchema, response: { 201: clienteSchema } } },
    async (request, reply) => reply.status(201).send(await criarCliente(request.body, request.usuario!.id)));

  r.patch("/clientes/:id", { preHandler: exigirDono, schema: { params: idParams, body: clientePatchSchema, response: { 200: clienteSchema } } },
    async (request) => atualizarCliente(request.params.id, request.body, request.usuario!.id));

  r.delete("/clientes/:id", { preHandler: exigirDono, schema: { params: idParams, body: desativarClienteSchema } },
    async (request, reply) => {
      await desativarCliente(request.params.id, request.body.motivo, request.usuario!.id);
      return reply.status(204).send();
    });
}
