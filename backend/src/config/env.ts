import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().url(),

  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET deve ter ao menos 32 chars"),
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET deve ter ao menos 32 chars"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  REFRESH_TTL_DIAS: z.coerce.number().int().positive().default(7),
  BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),

  APP_FUSO_HORARIO: z.string().default("America/Sao_Paulo"),

  // "O que devo comprar?": folga de segurança (dias de venda além do prazo do fornecedor) e prazo
  // assumido quando o produto não tem fornecedor cadastrado.
  ANALISE_FOLGA_DIAS: z.coerce.number().int().min(0).max(120).default(7),
  ANALISE_PRAZO_PADRAO_DIAS: z.coerce.number().int().min(0).max(120).default(7),

  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),

  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_GLOBAL_WINDOW: z.string().default("1 minute"),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_LOGIN_WINDOW: z.string().default("1 minute"),
});

const resultado = envSchema.safeParse(process.env);
if (!resultado.success) {
  process.stderr.write(`Variáveis de ambiente inválidas:\n${JSON.stringify(resultado.error.flatten().fieldErrors, null, 2)}\n`);
  process.exit(1);
}

export const env = resultado.data;
export const emProducao = env.NODE_ENV === "production";
