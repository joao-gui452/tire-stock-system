/**
 * CNPJ numérico ou alfanumérico (Nota Técnica Conjunta 2025.001): 12 posições com dígitos ou letras
 * maiúsculas e 2 dígitos verificadores. No módulo 11, cada caractere vale o código ASCII menos 48
 * (para dígitos é o próprio número, então o CNPJ antigo continua igual).
 */
const CNPJ_RE = /^[0-9A-Z]{12}[0-9]{2}$/;

/** Resto do módulo 11 com pesos 2 a 9 da direita para a esquerda; restos 0 e 1 viram dígito 0. */
export function digitoModulo11(texto: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = texto.length - 1; i >= 0; i--) {
    soma += (texto.charCodeAt(i) - 48) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Tira pontuação e espaços e põe em maiúsculas ("11.222.333/0001-81" vira "11222333000181"). */
export const normalizarCnpj = (texto: string): string => texto.replace(/[.\-/\s]/g, "").toUpperCase();

/** Espera o CNPJ já normalizado. */
export function cnpjValido(cnpj: string): boolean {
  if (!CNPJ_RE.test(cnpj) || /^(.)\1{13}$/.test(cnpj)) return false;
  const base = cnpj.slice(0, 12);
  const d1 = digitoModulo11(base);
  return cnpj === `${base}${d1}${digitoModulo11(`${base}${d1}`)}`;
}

/** "11222333000181" vira "11.222.333/0001-81"; outro formato (ex.: CPF) volta como veio. */
export const formatarCnpj = (cnpj: string): string =>
  CNPJ_RE.test(cnpj) ? `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}` : cnpj;
