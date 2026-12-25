/**
 * Valores de exemplo que estão ESCRITOS no repositório (.env.example). Servem para desenvolver; em produção
 * qualquer pessoa com acesso ao código os conheceria, então o sistema se recusa a usá-los.
 */
export const SENHA_EXEMPLO = "troque-esta-senha-123";
const MARCAS_DE_EXEMPLO = /dev-only|troque|teste-|borracharia_dev/i;
/** `openssl rand -hex 32` tem até 16 símbolos diferentes; "aaaa…" ou "12341234…" ficam bem abaixo disto. */
const SIMBOLOS_MINIMOS = 10;

export interface ConfiguracaoSensivel {
  NODE_ENV: string;
  DATABASE_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
}
export interface Problema {
  variavel: keyof ConfiguracaoSensivel;
  mensagem: string;
}

/** Segredos inaceitáveis em produção. As mensagens nunca repetem o valor (vão para o log). */
export function problemasDeProducao(e: ConfiguracaoSensivel): Problema[] {
  if (e.NODE_ENV !== "production") return [];
  const problemas: Problema[] = [];
  const recusar = (variavel: Problema["variavel"], porque: string) =>
    problemas.push({ variavel, mensagem: `${variavel} ${porque}. Gere um valor novo com: openssl rand -hex 32` });

  for (const v of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"] as const) {
    if (MARCAS_DE_EXEMPLO.test(e[v])) recusar(v, "é o valor de exemplo do repositório");
    else if (new Set(e[v]).size < SIMBOLOS_MINIMOS) recusar(v, "é fácil de adivinhar");
  }
  if (e.JWT_ACCESS_SECRET === e.JWT_REFRESH_SECRET) recusar("JWT_REFRESH_SECRET", "é igual ao JWT_ACCESS_SECRET");
  if (MARCAS_DE_EXEMPLO.test(decodeURIComponent(new URL(e.DATABASE_URL).password))) recusar("DATABASE_URL", "usa a senha de banco de exemplo do repositório");
  return problemas;
}
