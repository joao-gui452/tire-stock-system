import { env } from "../config/env.js";
import { sql } from "../lib/db.js";
import type { UsoTokens } from "./precos.js";
import { custoEstimadoUsd } from "./precos.js";

export interface Consumo {
  gastoHojeUsd(): Promise<number>;
  /** Soma o uso do dia e devolve o custo estimado desta chamada. */
  registrar(modelo: string, uso: UsoTokens): Promise<number>;
}

/** Data local do negócio (fuso APP_FUSO_HORARIO), calculada no banco para não depender do relógio do app. */
const DIA_LOCAL = () => sql`(now() AT TIME ZONE ${env.APP_FUSO_HORARIO})::date`;

export const consumoPostgres: Consumo = {
  async gastoHojeUsd() {
    const [l] = await sql<{ custoUsd: number }[]>`SELECT custo_usd FROM consumo_ia WHERE dia = ${DIA_LOCAL()}`;
    return l?.custoUsd ?? 0;
  },
  async registrar(modelo, uso) {
    const custo = custoEstimadoUsd(modelo, uso);
    await sql`
      INSERT INTO consumo_ia (dia, requisicoes, tokens_entrada, tokens_saida, tokens_cache_leitura, tokens_cache_escrita, custo_usd)
      VALUES (${DIA_LOCAL()}, 1, ${uso.entrada}, ${uso.saida}, ${uso.cacheLeitura}, ${uso.cacheEscrita}, ${custo})
      ON CONFLICT (dia) DO UPDATE SET
        requisicoes = consumo_ia.requisicoes + 1,
        tokens_entrada = consumo_ia.tokens_entrada + EXCLUDED.tokens_entrada,
        tokens_saida = consumo_ia.tokens_saida + EXCLUDED.tokens_saida,
        tokens_cache_leitura = consumo_ia.tokens_cache_leitura + EXCLUDED.tokens_cache_leitura,
        tokens_cache_escrita = consumo_ia.tokens_cache_escrita + EXCLUDED.tokens_cache_escrita,
        custo_usd = consumo_ia.custo_usd + EXCLUDED.custo_usd
    `;
    return custo;
  },
};
