import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

// O .env é ÚNICO e fica na raiz do monorepo (padrão Sirius): carrega antes do Next ler o ambiente.
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
nextEnv.loadEnvConfig(raiz, process.env.NODE_ENV !== "production", console, true);

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Gera .next/standalone (servidor + só os módulos usados) para a imagem de produção.
  output: "standalone",
  outputFileTracingRoot: raiz,
  transpilePackages: ["@borracharia/shared"],
};

export default nextConfig;
