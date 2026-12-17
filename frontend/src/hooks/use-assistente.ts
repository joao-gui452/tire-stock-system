"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  assistenteStatusSchema,
  mensagemRespostaSchema,
  resumoDiarioSchema,
  type AssistenteStatus,
  type MensagemResposta,
  type ResumoDiario,
} from "@borracharia/shared";
import { api } from "@/lib/api-client";
import { extrairResultadoProposta, montarPayloadMensagem, type EntradaMensagem } from "@/lib/assistente-logica";

export function useAssistenteStatus() {
  return useQuery<AssistenteStatus>({
    queryKey: ["assistente", "status"],
    queryFn: async () => assistenteStatusSchema.parse((await api.get("/assistente/status")).data),
    refetchInterval: 60_000,
  });
}

export function useResumoDiario(habilitado = true) {
  return useQuery<ResumoDiario>({
    queryKey: ["assistente", "resumo-diario"],
    enabled: habilitado,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => resumoDiarioSchema.parse((await api.get("/assistente/resumo-diario")).data),
  });
}

export function useEnviarMensagem() {
  const qc = useQueryClient();
  return useMutation<MensagemResposta, unknown, EntradaMensagem>({
    mutationFn: async (entrada) =>
      mensagemRespostaSchema.parse((await api.post("/assistente/mensagens", montarPayloadMensagem(entrada), { timeout: 90_000 })).data),
    // O gasto do dia muda a cada resposta.
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assistente", "status"] }),
  });
}

/** Confirmar executa a ação nos serviços normais: invalida estoque, produtos e compras. */
export function useResolverProposta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, acao }: { id: string; acao: "confirmar" | "recusar" }) =>
      extrairResultadoProposta((await api.post(`/assistente/propostas/${id}/${acao}`)).data),
    onSuccess: (_d, v) => {
      if (v.acao === "confirmar") {
        return Promise.all(["produtos", "compras", "vendas", "analises"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      }
      return undefined;
    },
  });
}
