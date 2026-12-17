import type { Urgencia } from "@borracharia/shared";
import { calcularDiasEstoque } from "./demanda.js";
import { formatarNumero } from "./numeros.js";

export interface EntradaSugestao {
  saldo: number;
  estoqueMinimo: number;
  vendaDia: number;
  prazoDias: number;
  folgaDias: number;
  /** false quando o produto não tem fornecedor e o prazo é o padrão. */
  prazoDoFornecedor: boolean;
}

export interface ResultadoSugestao {
  urgencia: Urgencia;
  quantidadeSugerida: number;
  diasEstoque: number | null;
  motivo: string;
}

/**
 * Sugestão = o que falta para cobrir (prazo do fornecedor + folga) dias de venda, nunca abaixo do
 * estoque mínimo. Saldo negativo (erro herdado da planilha) é tratado como zero e avisado no motivo.
 */
export function sugerirCompra(e: EntradaSugestao): ResultadoSugestao {
  const saldoNegativo = e.saldo < 0;
  const saldo = Math.max(0, e.saldo);
  const horizonte = e.prazoDias + e.folgaDias;
  const diasEstoque = calcularDiasEstoque(saldo, e.vendaDia);
  const temVenda = e.vendaDia > 0;

  const alvo = Math.max(e.vendaDia * horizonte, e.estoqueMinimo);
  // toFixed corta ruído de ponto flutuante (ex.: 0,1 × 30 = 3,0000000000000004) antes do teto.
  const quantidadeSugerida = Math.max(0, Math.ceil(Number((alvo - saldo).toFixed(6))));

  let urgencia: Urgencia = "OK";
  if (temVenda && (saldo <= 0 || (diasEstoque !== null && diasEstoque < e.prazoDias))) urgencia = "CRITICO";
  else if (quantidadeSugerida > 0) urgencia = "ATENCAO";

  const partes: string[] = [];
  if (saldoNegativo) partes.push(`estoque negativo (${e.saldo}): confira o inventário`);
  else if (saldo === 0) partes.push("sem estoque");
  else if (saldo <= e.estoqueMinimo && e.estoqueMinimo > 0) partes.push(`estoque ${saldo}, mínimo ${e.estoqueMinimo}`);

  if (temVenda) {
    partes.push(`vende ${formatarNumero(e.vendaDia)}/dia`);
    if (diasEstoque !== null && saldo > 0) partes.push(`acaba em ${formatarNumero(diasEstoque, 0)} ${diasEstoque === 1 ? "dia" : "dias"}`);
    partes.push(`${e.prazoDoFornecedor ? "fornecedor leva" : "prazo padrão"} ${e.prazoDias} ${e.prazoDias === 1 ? "dia" : "dias"}`);
  } else {
    partes.push("sem vendas nos últimos 90 dias");
  }

  const motivo = partes.join("; ");
  return { urgencia, quantidadeSugerida, diasEstoque, motivo: motivo.charAt(0).toUpperCase() + motivo.slice(1) };
}

const PESO_URGENCIA: Record<Urgencia, number> = { CRITICO: 0, ATENCAO: 1, OK: 2 };

interface Ordenavel {
  urgencia: Urgencia;
  lucroPotencial: number | null;
  nome: string;
}

/** Mais urgente primeiro; dentro da mesma urgência, quem dá mais lucro; sem lucro conhecido por último. */
export function ordenarSugestoes<T extends Ordenavel>(itens: readonly T[]): T[] {
  return [...itens].sort((a, b) => {
    const porUrgencia = PESO_URGENCIA[a.urgencia] - PESO_URGENCIA[b.urgencia];
    if (porUrgencia !== 0) return porUrgencia;
    const la = a.lucroPotencial ?? -Infinity;
    const lb = b.lucroPotencial ?? -Infinity;
    if (la !== lb) return lb - la;
    return a.nome.localeCompare(b.nome, "pt-BR");
  });
}
