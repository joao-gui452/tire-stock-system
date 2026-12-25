import { createHash, randomBytes } from "node:crypto";
import type { Papel } from "@borracharia/shared";
import { env } from "../config/env.js";
import { sql, type Tx } from "../lib/db.js";

export interface UsuarioDaSessao {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  senhaHash: string;
  senhaProvisoria: boolean;
  /** Provisória e fora do prazo: não serve para mais nada. */
  senhaExpirada: boolean;
}

/** Colunas `senha_provisoria` e `senha_expirada` de um SELECT em `usuario`. */
export const estadoDaSenha = () => sql`
  senha_provisoria_expira_em IS NOT NULL AS senha_provisoria,
  coalesce(senha_provisoria_expira_em <= now(), false) AS senha_expirada
`;

const hash = (token: string): string => createHash("sha256").update(token).digest("hex");

export const revogarTodas = (tx: Tx, usuarioId: string) => tx`UPDATE refresh_token SET revogado_em = now() WHERE usuario_id = ${usuarioId} AND revogado_em IS NULL`;

export async function emitirRefresh(usuarioId: string, tx: Tx | typeof sql = sql): Promise<string> {
  const token = randomBytes(48).toString("base64url");
  await tx`
    INSERT INTO refresh_token (usuario_id, token_hash, expira_em)
    VALUES (${usuarioId}, ${hash(token)}, now() + make_interval(days => ${env.REFRESH_TTL_DIAS}))
  `;
  return token;
}

/**
 * Abre a sessão do login. A senha foi conferida antes, fora de transação: se ela mudou nesse meio-tempo, a sessão
 * nasceria depois da revogação geral e escaparia dela. Por isso confere de novo com a linha travada.
 */
export async function abrirPrimeiroRefresh(u: UsuarioDaSessao): Promise<string | null> {
  return sql.begin(async (tx) => {
    const [igual] = await tx`SELECT id FROM usuario WHERE id = ${u.id} AND ativo AND senha_hash = ${u.senhaHash} FOR UPDATE`;
    return igual ? emitirRefresh(u.id, tx) : null;
  }) as Promise<string | null>;
}

/**
 * Troca o token por um novo (cada um vale uma vez só). Se ele já tinha sido usado (reuso = possível roubo), ou
 * se o usuário foi desativado ou está com a provisória vencida, encerra TODAS as sessões do usuário e devolve null.
 *
 * Tudo numa transação que trava a linha do usuário: sem isso, um token novo podia ser criado logo depois da
 * revogação geral (reuso ou troca de senha simultânea) e escapar dela.
 */
export async function rotacionarRefresh(token: string): Promise<{ usuario: UsuarioDaSessao; token: string } | null> {
  return sql.begin(async (tx) => {
    const [dono] = await tx<{ usuarioId: string }[]>`SELECT usuario_id FROM refresh_token WHERE token_hash = ${hash(token)}`;
    if (!dono) return null;
    const [u] = await tx<(UsuarioDaSessao & { ativo: boolean })[]>`
      SELECT id, nome, email, papel, senha_hash, ativo, ${estadoDaSenha()} FROM usuario WHERE id = ${dono.usuarioId} FOR UPDATE
    `;
    const [consumido] = await tx`
      UPDATE refresh_token SET revogado_em = now()
      WHERE token_hash = ${hash(token)} AND revogado_em IS NULL AND expira_em > now()
      RETURNING id
    `;
    if (!u?.ativo || u.senhaExpirada || !consumido) {
      await revogarTodas(tx, dono.usuarioId);
      return null;
    }
    const { ativo: _ativo, ...usuario } = u;
    return { usuario, token: await emitirRefresh(u.id, tx) };
  }) as Promise<{ usuario: UsuarioDaSessao; token: string } | null>;
}

export async function revogarRefresh(token: string): Promise<void> {
  await sql`UPDATE refresh_token SET revogado_em = now() WHERE token_hash = ${hash(token)} AND revogado_em IS NULL`;
}
