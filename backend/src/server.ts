import Fastify, { type RouteOptions } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { serializerCompiler, validatorCompiler, hasZodFastifySchemaValidationErrors, type ZodTypeProvider } from "fastify-type-provider-zod";
import { env, emProducao } from "./config/env.js";
import { sql } from "./lib/db.js";
import { chaveDoCliente, ehProxyConfiavel } from "./lib/cliente.js";
import { logger } from "./lib/logger.js";
import { ErroAplicacao } from "./lib/erros.js";
import { conferirOrigem } from "./auth/origem.js";
import authPlugin from "./auth/plugin.js";
import { recusarSenhaDeExemplo } from "./auth/senha-exemplo.js";
import authRoutes from "./routes/auth.routes.js";
import produtosRoutes from "./routes/produtos.routes.js";
import juncaoRoutes from "./routes/juncao.routes.js";
import categoriasRoutes from "./routes/categorias.routes.js";
import estoqueRoutes from "./routes/estoque.routes.js";
import fornecedoresRoutes from "./routes/fornecedores.routes.js";
import analisesRoutes from "./routes/analises.routes.js";
import clientesRoutes from "./routes/clientes.routes.js";
import assistenteRoutes from "./routes/assistente.routes.js";
import vendasRoutes from "./routes/vendas.routes.js";
import comprasRoutes from "./routes/compras.routes.js";
import notasFiscaisRoutes from "./routes/notas-fiscais.routes.js";
import type {} from "./types/fastify.js";

/** O maior pedido comum (200 itens de compra) passa longe disto. Rota que precisa de mais declara o seu `bodyLimit`. */
const CORPO_MAXIMO = 128 * 1024;
/** Quem está digitando corrige os primeiros erros; devolver milhares só serviria para gastar a memória da API. */
const MAX_DETALHES = 20;

/** `aoRegistrarRota`: os testes de permissão percorrem todas as rotas, para nenhuma nova escapar da matriz. */
export async function buildServer(aoRegistrarRota?: (rota: RouteOptions) => void) {
  const app = Fastify({ loggerInstance: logger, trustProxy: ehProxyConfiavel, bodyLimit: CORPO_MAXIMO }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  if (aoRegistrarRota) app.addHook("onRoute", aoRegistrarRota);
  await app.register(helmet, {
    // A API só devolve JSON: nada nela precisa carregar recurso nem ser mostrado em quadro.
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    // Só este endereço: o domínio pai é dividido com outro sistema, que não pode ser afetado por nós.
    strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
    referrerPolicy: { policy: "no-referrer" },
  });
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    maxAge: 600,
  });
  app.addHook("onRequest", conferirOrigem);
  // Estoque, clientes e sessão não ficam guardados em navegador nem em proxy.
  app.addHook("onSend", async (_request, reply) => void reply.header("cache-control", "no-store"));
  await app.register(cookie);
  await app.register(rateLimit, { max: env.RATE_LIMIT_GLOBAL_MAX, timeWindow: env.RATE_LIMIT_GLOBAL_WINDOW, keyGenerator: chaveDoCliente });
  await app.register(authPlugin);

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof ErroAplicacao) {
      return reply.status(err.statusHttp).send({ erro: { codigo: err.codigo, mensagem: err.mensagem, detalhes: err.detalhes } });
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(400).send({ erro: { codigo: "VALIDACAO", mensagem: "Dados inválidos", detalhes: err.validation.slice(0, MAX_DETALHES) } });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) request.log.error({ err }, "erro não tratado");
    if (status === 429) return reply.status(429).send({ erro: { codigo: "MUITAS_REQUISICOES", mensagem: "Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo." } });
    return reply.status(status).send({
      erro: { codigo: "ERRO_INTERNO", mensagem: status >= 500 && emProducao ? "Erro interno" : (err as Error).message },
    });
  });

  app.get("/health", async () => {
    await sql`SELECT 1`;
    return { status: "ok" };
  });

  await app.register(
    async (v1) => {
      await v1.register(authRoutes);
      await v1.register(produtosRoutes);
      await v1.register(juncaoRoutes);
      await v1.register(categoriasRoutes);
      await v1.register(estoqueRoutes);
      await v1.register(fornecedoresRoutes);
      await v1.register(vendasRoutes);
      await v1.register(assistenteRoutes);
      await v1.register(comprasRoutes);
      await v1.register(notasFiscaisRoutes);
      await v1.register(analisesRoutes);
      await v1.register(clientesRoutes);
    },
    { prefix: "/api/v1" },
  );

  return app;
}

async function main(): Promise<void> {
  if (emProducao) await recusarSenhaDeExemplo();
  const app = await buildServer();
  const encerrar = async (): Promise<void> => {
    await app.close();
    await sql.end({ timeout: 5 });
    process.exit(0);
  };
  process.on("SIGINT", encerrar);
  process.on("SIGTERM", encerrar);
  await app.listen({ port: env.API_PORT, host: "0.0.0.0" });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    logger.fatal({ err }, "falha ao iniciar");
    process.exit(1);
  });
}
