import { cnpjValido, normalizarCnpj } from "@borracharia/shared";
import { z } from "zod";
import { lerRede } from "../lib/ip-cliente.js";
import { problemasDeProducao } from "./exemplos.js";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().url(),

  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET deve ter ao menos 32 chars"),
  // Assina o cookie de "aparelho conhecido" (auth/limite-login.ts). O token de sessão em si é aleatório.
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET deve ter ao menos 32 chars"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  REFRESH_TTL_DIAS: z.coerce.number().int().positive().default(7),
  // Prazo para usar a senha provisória (primeiro acesso ou esquecimento). Depois disso, é preciso gerar outra.
  SENHA_PROVISORIA_HORAS: z.coerce.number().int().min(1).max(720).default(72),
  BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),

  APP_FUSO_HORARIO: z.string().default("America/Sao_Paulo"),

  // "O que devo comprar?": folga de segurança (dias de venda além do prazo do fornecedor) e prazo
  // assumido quando o produto não tem fornecedor cadastrado.
  ANALISE_FOLGA_DIAS: z.coerce.number().int().min(0).max(120).default(7),
  ANALISE_PRAZO_PADRAO_DIAS: z.coerce.number().int().min(0).max(120).default(7),

  // Entrada por nota fiscal (XML da NF-e). Sem LOJA_CNPJ a nota é aceita com aviso de que o destinatário não foi conferido.
  LOJA_CNPJ: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? normalizarCnpj(v) : undefined),
    z.string().refine(cnpjValido, "LOJA_CNPJ não é um CNPJ válido").optional(),
  ),
  NFE_XML_MAX_KB: z.coerce.number().int().min(50).max(20_000).default(2048),
  NFE_VARIACAO_CUSTO_MAX_PCT: z.coerce.number().min(0).max(1000).default(15),

  // Assistente de IA. Sem ANTHROPIC_API_KEY o assistente fica inativo e o resto do sistema segue normal.
  ANTHROPIC_API_KEY: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(20).optional()),
  ANTHROPIC_MODELO_RAPIDO: z.string().min(1).default("claude-haiku-5-5"),
  ANTHROPIC_MODELO_ANALISE: z.string().min(1).default("claude-sonnet-5-5"),
  ASSISTENTE_LIMITE_DIARIO_USD: z.coerce.number().positive().max(1000).default(2),
  ASSISTENTE_RATE_MAX: z.coerce.number().int().positive().default(20),
  ASSISTENTE_RATE_WINDOW: z.string().default("1 minute"),

  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
    // A comparação é exata: "*", caminho ou barra no fim nunca casariam com o que o navegador envia.
    .refine((v) => v.every((o) => URL.canParse(o) && new URL(o).origin === o), "use só origens completas, sem barra no fim (ex.: https://site.exemplo.com.br)"),

  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_GLOBAL_WINDOW: z.string().default("1 minute"),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_LOGIN_WINDOW: z.string().default("1 minute"),
  // Senhas erradas por CONTA, somando todos os IPs. Aparelho que já entrou tem contagem própria.
  LOGIN_CONTA_MAX_FALHAS: z.coerce.number().int().positive().default(10),
  LOGIN_CONTA_JANELA_MINUTOS: z.coerce.number().int().positive().max(1440).default(15),

  // Proxies na frente da API (IP ou CIDR, separados por vírgula). Vazio = conexão direta: nenhum
  // cabeçalho de IP é aceito. Só quem está nesta lista pode dizer qual é o IP do cliente.
  PROXIES_CONFIAVEIS: z
    .string()
    .default("")
    .transform((v, ctx) =>
      v.split(",").map((s) => s.trim()).filter(Boolean).flatMap((texto) => {
        const rede = lerRede(texto);
        if (rede) return [rede];
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `"${texto}" não é um IP nem um CIDR válido (e /0 não é aceito)` });
        return [];
      }),
    ),
  // Cabeçalho em que a borda informa o IP real (Cloudflare: cf-connecting-ip). Só vale vindo dos proxies acima.
  CABECALHO_IP_CLIENTE: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, "nome de cabeçalho inválido").optional(),
  ),
}).refine((e) => !e.CABECALHO_IP_CLIENTE || e.PROXIES_CONFIAVEIS.length > 0, {
  path: ["CABECALHO_IP_CLIENTE"],
  message: "exige PROXIES_CONFIAVEIS: sem proxy confiável o cabeçalho poderia ser forjado",
}).superRefine((e, ctx) => {
  for (const p of problemasDeProducao(e)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [p.variavel], message: p.mensagem });
});

const resultado = envSchema.safeParse(process.env);
if (!resultado.success) {
  process.stderr.write(`Variáveis de ambiente inválidas:\n${JSON.stringify(resultado.error.flatten().fieldErrors, null, 2)}\n`);
  process.exit(1);
}

export const env = resultado.data;
export const emProducao = env.NODE_ENV === "production";
