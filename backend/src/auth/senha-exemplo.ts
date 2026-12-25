import { SENHA_EXEMPLO } from "../config/exemplos.js";
import { sql } from "../lib/db.js";
import { conferirSenha } from "./senha.js";

/**
 * O banco trazido do PC de desenvolvimento vem com a senha de exemplo, que está escrita no repositório.
 * A API não sobe em produção enquanto algum usuário ativo ainda a usa.
 */
export async function recusarSenhaDeExemplo(): Promise<void> {
  const usuarios = await sql<{ email: string; senhaHash: string }[]>`SELECT email, senha_hash FROM usuario WHERE ativo ORDER BY email`;
  const comExemplo: string[] = [];
  for (const u of usuarios) if (await conferirSenha(SENHA_EXEMPLO, u.senhaHash)) comExemplo.push(u.email);
  if (comExemplo.length > 0) {
    throw new Error(`A API não vai subir: ${comExemplo.join(", ")} ainda usa a senha de exemplo do repositório. Troque com: scripts/ops/trocar-senha.sh --provisoria ${comExemplo[0]} "Primeiro acesso"`);
  }
}
