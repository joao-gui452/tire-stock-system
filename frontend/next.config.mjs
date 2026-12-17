import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

// O .env é ÚNICO e fica na raiz do monorepo (padrão Sirius): carrega antes do Next ler o ambiente.
nextEnv.loadEnvConfig(resolve(dirname(fileURLToPath(import.meta.url)), ".."), process.env.NODE_ENV !== "production", console, true);

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@borracharia/shared"],
};

export default nextConfig;
