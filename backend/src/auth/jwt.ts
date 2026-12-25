import jwt from "jsonwebtoken";
import { z } from "zod";
import { PAPEIS } from "@borracharia/shared";
import { env } from "../config/env.js";
import { ErroNaoAutenticado } from "../lib/erros.js";

const payloadSchema = z.object({
  sub: z.string().uuid(),
  papel: z.enum(PAPEIS),
  nome: z.string(),
  /** Ver `marcaDaSenha`. */
  marca: z.string(),
});
export type PayloadAcesso = z.infer<typeof payloadSchema>;

export function assinarAcesso(p: PayloadAcesso): string {
  return jwt.sign(p, env.JWT_ACCESS_SECRET, { algorithm: "HS256", expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions["expiresIn"] });
}

export function verificarAcesso(token: string): PayloadAcesso {
  try {
    const decodificado = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    return payloadSchema.parse(decodificado);
  } catch {
    throw new ErroNaoAutenticado("Sessão inválida ou expirada");
  }
}
