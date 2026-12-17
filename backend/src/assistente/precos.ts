/**
 * Preços por milhão de tokens (US$), conferidos nas docs oficiais em 2026-12-16
 * (platform.claude.com/docs/en/models/{haiku-5-5,sonnet-5-5}/overview). Revisar quando mudar o modelo.
 * O gasto calculado aqui é uma ESTIMATIVA para o limite diário, não a fatura.
 */
export interface FaixaPreco {
  entrada: number;
  saida: number;
  cacheLeitura: number;
  cacheEscrita5m: number;
}

export interface PrecoModelo {
  base: FaixaPreco;
  /** Haiku 5.5 cobra mais por prompts acima deste tamanho; ausente = preço único. */
  acimaDeTokens?: number;
  acima?: FaixaPreco;
}

export const PRECOS: Readonly<Record<string, PrecoModelo>> = {
  "claude-haiku-5-5": {
    base: { entrada: 0.1, saida: 0.5, cacheLeitura: 0.01, cacheEscrita5m: 0.125 },
    acimaDeTokens: 100_000,
    acima: { entrada: 0.5, saida: 2.5, cacheLeitura: 0.05, cacheEscrita5m: 0.625 },
  },
  "claude-sonnet-5-5": {
    base: { entrada: 2, saida: 10, cacheLeitura: 0.1, cacheEscrita5m: 2.5 },
  },
};

/** Modelo sem preço conhecido (configurado no .env): usa o MAIS CARO conhecido, para nunca subestimar. */
const PRECO_CONSERVADOR: PrecoModelo = {
  base: { entrada: 2, saida: 10, cacheLeitura: 0.1, cacheEscrita5m: 2.5 },
  acimaDeTokens: 100_000,
  acima: { entrada: 4, saida: 20, cacheLeitura: 0.2, cacheEscrita5m: 5 },
};

export interface UsoTokens {
  /** Tokens de entrada NÃO vindos de cache. */
  entrada: number;
  saida: number;
  cacheLeitura: number;
  cacheEscrita: number;
}

const POR_MILHAO = 1_000_000;

export function custoEstimadoUsd(modelo: string, uso: UsoTokens): number {
  const preco = PRECOS[modelo] ?? PRECO_CONSERVADOR;
  const tamanhoPrompt = uso.entrada + uso.cacheLeitura + uso.cacheEscrita;
  const faixa = preco.acimaDeTokens !== undefined && preco.acima && tamanhoPrompt > preco.acimaDeTokens ? preco.acima : preco.base;
  const usd =
    (uso.entrada * faixa.entrada + uso.saida * faixa.saida + uso.cacheLeitura * faixa.cacheLeitura + uso.cacheEscrita * faixa.cacheEscrita5m) /
    POR_MILHAO;
  return Number(usd.toFixed(6));
}
