#!/usr/bin/env node
/**
 * migrar.mjs — roda as migrations SQL (node-pg-migrate) usando DATABASE_URL do .env da raiz.
 * Uso: node --env-file=../.env scripts/migrar.mjs <up|down|reset>
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runner } from "node-pg-migrate";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../migrations");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  process.stderr.write("DATABASE_URL não definida (veja .env.example)\n");
  process.exit(1);
}

const comando = process.argv[2] ?? "up";
const base = { databaseUrl, dir, migrationsTable: "pgmigrations", log: (m) => process.stdout.write(`${m}\n`) };

if (comando === "up") {
  await runner({ ...base, direction: "up" });
} else if (comando === "down") {
  await runner({ ...base, direction: "down", count: 1 });
} else if (comando === "reset") {
  if (process.env.NODE_ENV === "production") {
    process.stderr.write("reset é proibido em produção\n");
    process.exit(1);
  }
  await runner({ ...base, direction: "down", count: Infinity });
  await runner({ ...base, direction: "up" });
} else {
  process.stderr.write(`comando desconhecido: ${comando}\n`);
  process.exit(1);
}
