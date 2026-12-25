/**
 * Troca a senha de um usuário e encerra todas as sessões dele. Enquanto não há tela para isso.
 * Uso: node dist/cli/trocar-senha.js <email> <motivo>   (a senha nova vem pela entrada padrão, para não
 * aparecer no histórico do terminal nem na lista de processos). Em produção: scripts/ops/trocar-senha.sh
 */
import { text } from "node:stream/consumers";
import { z } from "zod";
import { motivoSchema } from "@borracharia/shared";
import { hashSenha, senhaNovaSchema } from "../auth/senha.js";
import { registrarAuditoria } from "../lib/audit.js";
import { sql } from "../lib/db.js";

const entrada = z
  .object({
    email: z.string().trim().toLowerCase().email("e-mail inválido"),
    motivo: motivoSchema,
    senha: senhaNovaSchema,
  })
  .safeParse({ email: process.argv[2], motivo: process.argv[3], senha: (await text(process.stdin)).replace(/\r?\n$/, "") });

if (!entrada.success) {
  process.stderr.write(`${entrada.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}\n`);
  process.exit(1);
}

const { email, motivo, senha } = entrada.data;
const senhaHash = await hashSenha(senha);
const trocou = await sql.begin(async (tx) => {
  const [u] = await tx<{ id: string }[]>`UPDATE usuario SET senha_hash = ${senhaHash} WHERE email = ${email} RETURNING id`;
  if (!u) return false;
  await tx`UPDATE refresh_token SET revogado_em = now() WHERE usuario_id = ${u.id} AND revogado_em IS NULL`;
  await registrarAuditoria(tx, { usuarioId: u.id, entidade: "usuario", entidadeId: u.id, acao: "TROCAR_SENHA", motivo });
  return true;
});
await sql.end();

if (!trocou) {
  process.stderr.write(`Usuário não encontrado: ${email}\n`);
  process.exit(1);
}
process.stdout.write(`Senha de ${email} trocada; sessões abertas foram encerradas.\n`);
