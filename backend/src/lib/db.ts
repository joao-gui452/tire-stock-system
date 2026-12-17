import postgres from "postgres";
import { env } from "../config/env.js";

export const sql = postgres(env.DATABASE_URL, {
  max: 10,
  idle_timeout: 30,
  connect_timeout: 10,
  transform: postgres.camel,
  // numeric do Postgres chega como string; convertemos para number (valores monetários < 1e6).
  types: {
    numeric: { to: 1700, from: [1700], serialize: (v: unknown) => String(v), parse: (v: string) => Number(v) },
  },
});

export type Tx = postgres.TransactionSql;
