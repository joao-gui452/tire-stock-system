import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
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

export const SENHA_MIN_CHARS = 12;
const SENHA_MAX_BYTES = 72;
const SIMBOLOS_MINIMOS = 5;

/** Regra única para senha NOVA (seed e trocar-senha). Quem já tem senha continua entrando com ela. */
export const senhaNovaSchema = z
  .string()
  .min(SENHA_MIN_CHARS, `a senha deve ter ao menos ${SENHA_MIN_CHARS} caracteres`)
  // O bcrypt ignora o que passa de 72 bytes: recusar é melhor do que cortar calado.
  .refine((s) => Buffer.byteLength(s) <= SENHA_MAX_BYTES, `a senha é longa demais (máximo ${SENHA_MAX_BYTES} bytes)`)
  .refine((s) => new Set(s).size >= SIMBOLOS_MINIMOS, "a senha repete demais os mesmos caracteres")
  .refine((s) => env.NODE_ENV !== "production" || s !== SENHA_EXEMPLO, "esta é a senha de exemplo do repositório: escolha outra");
