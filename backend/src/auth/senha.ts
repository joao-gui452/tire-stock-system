import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { senhaNovaSchema as regraSenhaNova } from "@borracharia/shared";
import { env } from "../config/env.js";
import { SENHA_EXEMPLO } from "../config/exemplos.js";

export const hashSenha = (senha: string): Promise<string> => bcrypt.hash(senha, env.BCRYPT_COST);
export const conferirSenha = (senha: string, hash: string): Promise<boolean> => bcrypt.compare(senha, hash);

// Hash fixo para igualar o tempo de resposta quando o e-mail não existe (anti-enumeração).
// O custo PRECISA ser o mesmo dos hashes reais: com custo menor a resposta sai mais rápida e entrega quais e-mails existem.
export const HASH_FALSO = bcrypt.hashSync("senha-inexistente", env.BCRYPT_COST);

/**
 * Marca da senha atual, gravada no token de acesso. Trocou a senha, a marca muda e os tokens antigos param
 * na hora, sem esperar vencer. É um HMAC: não revela nada sobre a senha nem sobre o hash.
 */
export const marcaDaSenha = (senhaHash: string): string =>
  createHmac("sha256", env.JWT_ACCESS_SECRET).update(`marca-da-senha:${senhaHash}`).digest("base64url").slice(0, 22);

/** A regra do sistema (shared) mais a que só o servidor confere. */
export const senhaNovaSchema = regraSenhaNova.refine(
  (s) => env.NODE_ENV !== "production" || s !== SENHA_EXEMPLO,
  "Esta é a senha de exemplo do repositório: escolha outra",
);
