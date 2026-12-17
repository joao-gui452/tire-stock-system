import { defineConfig } from "vitest/config";

/**
 * Os módulos de serviço importam `config/env.ts`, que valida o ambiente no import.
 * Nos testes sem banco usamos valores de teste (o postgres.js só conecta na primeira query).
 * Os testes de integração rodam com TEST_DATABASE_URL apontando para um banco descartável.
 */
export default defineConfig({
  test: {
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://teste:teste@localhost:5434/teste_sem_banco",
      JWT_ACCESS_SECRET: "teste-access-secret-com-pelo-menos-32-caracteres",
      JWT_REFRESH_SECRET: "teste-refresh-secret-com-pelo-menos-32-caracteres",
      NODE_ENV: "test",
    },
  },
});
