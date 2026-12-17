/**
 * Parâmetros da demanda dinâmica. As janelas são ACUMULADAS (a de 60 dias inclui a de 30), então dar
 * mais peso às janelas curtas é dar mais peso ao ritmo recente. Os pesos somam 1.
 */
export const JANELAS_DEMANDA = [
  { dias: 30, peso: 0.5 },
  { dias: 60, peso: 0.3 },
  { dias: 90, peso: 0.2 },
] as const;

export const JANELA_MAXIMA_DIAS = Math.max(...JANELAS_DEMANDA.map((j) => j.dias));

/** Período padrão das análises de margem, giro e resumo. */
export const PERIODO_PADRAO_DIAS = 30;

/** Casas decimais usadas ao arredondar taxas (venda/dia) e margens. */
export const CASAS_TAXA = 4;
