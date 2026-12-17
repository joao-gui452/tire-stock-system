import { createHash, randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { sql } from "../lib/db.js";

const hash = (token: string): string => createHash("sha256").update(token).digest("hex");

export async function emitirRefresh(usuarioId: string): Promise<string> {
  const token = randomBytes(48).toString("base64url");
  await sql`
    INSERT INTO refresh_token (usuario_id, token_hash, expira_em)
    VALUES (${usuarioId}, ${hash(token)}, now() + make_interval(days => ${env.REFRESH_TTL_DIAS}))
  `;
  return token;
}

/**
 * Rotação: consome o token (UPDATE atômico) e devolve o dono. Se o token já tinha sido usado
 * (reuso = possível roubo), revoga TODA a família do usuário.
 */
export async function consumirRefresh(token: string): Promise<string | null> {
  const [usado] = await sql<{ usuarioId: string }[]>`
    UPDATE refresh_token SET revogado_em = now()
    WHERE token_hash = ${hash(token)} AND revogado_em IS NULL AND expira_em > now()
    RETURNING usuario_id
  `;
  if (usado) return usado.usuarioId;

  const [existente] = await sql<{ usuarioId: string }[]>`
    SELECT usuario_id FROM refresh_token WHERE token_hash = ${hash(token)}
  `;
  if (existente) await sql`UPDATE refresh_token SET revogado_em = now() WHERE usuario_id = ${existente.usuarioId} AND revogado_em IS NULL`;
  return null;
}

export async function revogarRefresh(token: string): Promise<void> {
  await sql`UPDATE refresh_token SET revogado_em = now() WHERE token_hash = ${hash(token)} AND revogado_em IS NULL`;
}
