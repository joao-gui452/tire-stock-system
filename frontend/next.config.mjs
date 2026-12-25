import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

// O .env é ÚNICO e fica na raiz do monorepo (padrão Sirius): carrega antes do Next ler o ambiente.
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
nextEnv.loadEnvConfig(raiz, process.env.NODE_ENV !== "production", console, true);

// Vão em TODA resposta do site. A CSP muda a cada pedido (nonce) e fica em src/middleware.ts.
const cabecalhosDeSeguranca = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Sem includeSubDomains nem preload: o domínio pai é dividido com outro sistema.
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Gera .next/standalone (servidor + só os módulos usados) para a imagem de produção.
  output: "standalone",
  outputFileTracingRoot: raiz,
  transpilePackages: ["@borracharia/shared"],
  // O site não usa <Image>: desligar tira do ar a rota /_next/image, que busca arquivos do lado do servidor.
  images: { unoptimized: true },
  headers: async () => [{ source: "/(.*)", headers: cabecalhosDeSeguranca }],
};

export default nextConfig;
