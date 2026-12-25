/**
 * Prepara o usuário do banco usado pela API. Em produção roda no container de migration, logo depois dela.
 * Não usa config/env.ts: aqui só existe a conexão do DONO do banco, e este passo não precisa dos segredos da API.
 */
import postgres from "postgres";
import { z } from "zod";
import { concederAcessoApi } from "../lib/acesso-banco.js";

const entrada = z
  .object({
    DATABASE_URL: z.string().url(),
    DB_API_USER: z.string().regex(/^[a-z][a-z0-9_]{2,62}$/, "use só letras minúsculas, números e _"),
    // Vai dentro de um endereço (postgres://usuario:senha@...): símbolos quebrariam a conexão.
    DB_API_PASSWORD: z.string().regex(/^[A-Za-z0-9_-]{24,}$/, "use 24 ou mais letras e números (openssl rand -hex 32)"),
  })
  .refine((e) => new URL(e.DATABASE_URL).username !== e.DB_API_USER, { path: ["DB_API_USER"], message: "precisa ser diferente do usuário dono do banco" })
  .refine((e) => new URL(e.DATABASE_URL).password !== e.DB_API_PASSWORD, { path: ["DB_API_PASSWORD"], message: "precisa ser diferente da senha do dono do banco" })
  .safeParse(process.env);
if (!entrada.success) {
  process.stderr.write(`${entrada.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}\n`);
  process.exit(1);
}

const sql = postgres(entrada.data.DATABASE_URL, { max: 1, onnotice: () => undefined });
try {
  await concederAcessoApi(sql, { usuario: entrada.data.DB_API_USER, senha: entrada.data.DB_API_PASSWORD });
  process.stdout.write(`acesso da API ao banco conferido (usuário ${entrada.data.DB_API_USER})\n`);
} finally {
  await sql.end({ timeout: 5 });
}
