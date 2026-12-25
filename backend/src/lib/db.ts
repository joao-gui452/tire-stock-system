import postgres from "postgres";
import { env } from "../config/env.js";

export const sql = postgres(env.DATABASE_URL, {
  max: 10,
  idle_timeout: 30,
  connect_timeout: 10,
  // Só nomes de COLUNA mudam de formato. `postgres.camel` também renomearia as chaves dentro de json/jsonb na
  // leitura, e `produto.atributos` usa chaves definidas pelo dono (ex.: tipo_de_filtro), que têm de voltar iguais.
  transform: { column: { from: postgres.toCamel, to: postgres.fromCamel } },
  // numeric do Postgres chega como string; convertemos para number (valores monetários < 1e6).
  types: {
    numeric: { to: 1700, from: [1700], serialize: (v: unknown) => String(v), parse: (v: string) => Number(v) },
  },
});

export type Tx = postgres.TransactionSql;
