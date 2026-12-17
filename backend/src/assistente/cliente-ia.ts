import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

/**
 * Porta mínima para a API da Anthropic. Os serviços dependem DESTA interface (injeção de
 * dependência), então os testes usam um dublê e nunca gastam com a API real.
 */
export interface ClienteIA {
  criarMensagem(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
}

const TIMEOUT_MS = 90_000;

let instancia: ClienteIA | null = null;

/** Cliente real. Só chamar quando `env.ANTHROPIC_API_KEY` existe (ver `assistenteAtivo`). */
export function clienteAnthropicReal(): ClienteIA {
  if (instancia) return instancia;
  if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY não configurada");
  const sdk = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: TIMEOUT_MS, maxRetries: 2 });
  instancia = { criarMensagem: (params) => sdk.messages.create(params) };
  return instancia;
}

export const assistenteAtivo = (): boolean => env.ANTHROPIC_API_KEY !== undefined;
