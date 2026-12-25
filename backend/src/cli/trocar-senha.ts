/**
 * Troca a senha de um usuário e encerra todas as sessões dele. Serve para quem esqueceu e para o primeiro acesso.
 * Uso: node dist/cli/trocar-senha.js <email> <motivo> [--provisoria]
 *
 * Com --provisoria a pessoa é obrigada a criar a própria senha ao entrar, dentro do prazo SENHA_PROVISORIA_HORAS.
 * A senha nova vem pela entrada padrão, para não aparecer no histórico do terminal nem na lista de processos, e
 * nunca é escrita aqui: o que sai de um container vai para o log do Docker. Em produção: scripts/ops/trocar-senha.sh
 */
import { text } from "node:stream/consumers";
import { z } from "zod";
import { motivoSchema } from "@borracharia/shared";
import { revogarTodas } from "../auth/refresh-token.js";
import { hashSenha, senhaNovaSchema } from "../auth/senha.js";
import { validadeProvisoria } from "../auth/senha-provisoria.js";
import { env } from "../config/env.js";
import { registrarAuditoria } from "../lib/audit.js";
import { sql } from "../lib/db.js";

const entrada = z
  .object({
    email: z.string().trim().toLowerCase().email("e-mail inválido"),
    motivo: motivoSchema,
    opcao: z.enum(["--provisoria"], { message: "a única opção é --provisoria" }).optional(),
    senha: senhaNovaSchema,
  })
  .safeParse({ email: process.argv[2], motivo: process.argv[3], opcao: process.argv[4], senha: (await text(process.stdin)).replace(/\r?\n$/, "") });

if (!entrada.success) {
  process.stderr.write(`${entrada.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}\n`);
  process.exit(1);
}

const { email, motivo, opcao, senha } = entrada.data;
const senhaProvisoria = opcao === "--provisoria";
const senhaHash = await hashSenha(senha);
const trocou = await sql.begin(async (tx) => {
  const [u] = await tx<{ id: string }[]>`
    UPDATE usuario SET senha_hash = ${senhaHash}, senha_provisoria_expira_em = ${senhaProvisoria ? validadeProvisoria() : null}
    WHERE email = ${email} RETURNING id
  `;
  if (!u) return false;
  await revogarTodas(tx, u.id);
  await registrarAuditoria(tx, { usuarioId: u.id, entidade: "usuario", entidadeId: u.id, acao: "TROCAR_SENHA", depois: { senhaProvisoria }, motivo });
  return true;
});
await sql.end();

if (!trocou) {
  process.stderr.write(`Usuário não encontrado: ${email}\n`);
  process.exit(1);
}
process.stdout.write(`Senha de ${email} trocada; sessões abertas foram encerradas.${senhaProvisoria ? ` É provisória e vale por ${env.SENHA_PROVISORIA_HORAS} horas.` : ""}\n`);
