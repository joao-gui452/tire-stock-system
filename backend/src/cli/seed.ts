/**
 * Cria o usuário DONO inicial (idempotente) a partir das variáveis SEED_DONO_* do ambiente.
 * Em produção a senha nasce provisória: quem preencheu o .env a conhece, então o dono cria a dele ao entrar.
 * Fica em src/ para ser compilado: a imagem de produção não tem tsx.
 */
import { z } from "zod";
import { hashSenha, senhaNovaSchema } from "../auth/senha.js";
import { validadeProvisoria } from "../auth/senha-provisoria.js";
import { emProducao, env } from "../config/env.js";
import { sql } from "../lib/db.js";

const entrada = z
  .object({ SEED_DONO_NOME: z.string().min(2), SEED_DONO_EMAIL: z.string().email(), SEED_DONO_SENHA: senhaNovaSchema })
  .safeParse(process.env);
if (!entrada.success) {
  process.stderr.write(`${entrada.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}\n`);
  process.exit(1);
}
const seedEnv = entrada.data;

const email = seedEnv.SEED_DONO_EMAIL.trim().toLowerCase();
const [existente] = await sql`SELECT id FROM usuario WHERE email = ${email}`;
if (existente) {
  process.stdout.write(`Usuário ${email} já existe — nada a fazer.\n`);
} else {
  const senhaHash = await hashSenha(seedEnv.SEED_DONO_SENHA);
  await sql`
    INSERT INTO usuario (nome, email, senha_hash, papel, senha_provisoria_expira_em)
    VALUES (${seedEnv.SEED_DONO_NOME}, ${email}, ${senhaHash}, 'DONO', ${emProducao ? validadeProvisoria() : null})
  `;
  process.stdout.write(`Dono criado: ${email}${emProducao ? ` (senha provisória: troque ao entrar, em até ${env.SENHA_PROVISORIA_HORAS} horas)` : ""}\n`);
}
await sql.end();
