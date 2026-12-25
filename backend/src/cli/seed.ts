/**
 * Cria o usuário DONO inicial (idempotente) a partir das variáveis SEED_DONO_* do ambiente.
 * Fica em src/ para ser compilado: a imagem de produção não tem tsx.
 */
import { z } from "zod";
import { hashSenha, senhaNovaSchema } from "../auth/senha.js";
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
  await sql`INSERT INTO usuario (nome, email, senha_hash, papel) VALUES (${seedEnv.SEED_DONO_NOME}, ${email}, ${await hashSenha(seedEnv.SEED_DONO_SENHA)}, 'DONO')`;
  process.stdout.write(`Dono criado: ${email}\n`);
}
await sql.end();
