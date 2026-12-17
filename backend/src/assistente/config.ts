/** Constantes do assistente. Valores de negócio ajustáveis ficam no `.env` (ver config/env.ts). */

/** Máximo de rodadas de ferramenta por mensagem do usuário (evita loop infinito e gasto). */
export const MAX_ITERACOES_FERRAMENTA = 8;

/** Limite de tokens de saída por chamada (resposta curta; sem streaming, abaixo do limite de timeout). */
export const MAX_TOKENS_RESPOSTA = 4096;

/** Quantas mensagens anteriores (texto) da conversa são reenviadas ao modelo. */
export const MAX_MENSAGENS_HISTORICO = 20;

/** Propostas pendentes por mais tempo que isto não podem mais ser confirmadas. */
export const PROPOSTA_VALIDADE_HORAS = 24;

/** Quantos resultados no máximo uma ferramenta de leitura devolve ao modelo (controla tokens). */
export const MAX_ITENS_RESULTADO_FERRAMENTA = 40;

/** Esforço de raciocínio: rápido para o dia a dia, médio para análise (default do Haiku 5.5 é medium). */
export const ESFORCO_RAPIDO = "low" as const;
export const ESFORCO_ANALISE = "medium" as const;

/** Resumo diário gerado por IA fica em memória por este tempo (evita gastar a cada abertura da tela). */
export const RESUMO_CACHE_MINUTOS = 60;

/** Itens exibidos no resumo diário. */
export const RESUMO_MAX_ALERTAS_COMPRA = 5;
/** Desconto total (R$) no período a partir do qual o resumo avisa "descontos altos". */
export const RESUMO_DESCONTO_ALTO_REAIS = 200;
/** Janela (dias) do resumo de descontos. */
export const RESUMO_JANELA_DIAS = 7;
