import { env } from "../config/env.js";
import { assistenteAtivo, clienteAnthropicReal, type ClienteIA } from "./cliente-ia.js";
import { consumoPostgres } from "./consumo.js";
import { conversasPostgres } from "./conversas.js";
import { criarRegistro } from "./ferramentas.js";
import type { DepsAssistente } from "./orquestrador.js";
import { criarProposta } from "./propostas.service.js";
import type { DepsResumo } from "./resumo-diario.js";

/** Cliente da IA em uso: null quando não há chave (assistente inativo). */
export const iaConfigurada = (): ClienteIA | null => (assistenteAtivo() ? clienteAnthropicReal() : null);

export function depsAssistente(ia: ClienteIA): DepsAssistente {
  return {
    ia,
    ferramentas: criarRegistro(),
    consumo: consumoPostgres,
    conversas: conversasPostgres,
    criarProposta: (payload, usuario, conversaId) => criarProposta(payload, usuario, conversaId),
    modelos: { rapido: env.ANTHROPIC_MODELO_RAPIDO, analise: env.ANTHROPIC_MODELO_ANALISE },
    limiteDiarioUsd: env.ASSISTENTE_LIMITE_DIARIO_USD,
    fusoHorario: env.APP_FUSO_HORARIO,
    agora: () => new Date(),
  };
}

export function depsResumo(ia: ClienteIA | null): DepsResumo {
  return {
    ia,
    consumo: consumoPostgres,
    modeloRapido: env.ANTHROPIC_MODELO_RAPIDO,
    limiteDiarioUsd: env.ASSISTENTE_LIMITE_DIARIO_USD,
    fusoHorario: env.APP_FUSO_HORARIO,
    agora: () => new Date(),
  };
}
