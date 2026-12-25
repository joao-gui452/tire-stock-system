import type { Papel } from "@borracharia/shared";

declare module "fastify" {
  interface FastifyRequest {
    usuario: { id: string; nome: string; papel: Papel; senhaProvisoria: boolean; marcaDaSenha: string } | null;
  }
}
