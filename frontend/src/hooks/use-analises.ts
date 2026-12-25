"use client";

import { useQuery } from "@tanstack/react-query";
import type { ComprarResposta, DescontosResposta, GiroResposta, MargemResposta, PeriodoQuery, ResumoResposta } from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "analises";

/** `habilitado` = só o dono pode ler (a API responde 403 para funcionário). */
export function useComprar(habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, "comprar"],
    enabled: habilitado,
    queryFn: async () => (await api.get<ComprarResposta>("/analises/comprar")).data,
  });
}

export function useResumo(periodo: PeriodoQuery, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, "resumo", periodo],
    enabled: habilitado,
    queryFn: async () => (await api.get<ResumoResposta>("/analises/resumo", { params: periodo })).data,
  });
}

export function useMargem(periodo: PeriodoQuery, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, "margem", periodo],
    enabled: habilitado,
    queryFn: async () => (await api.get<MargemResposta>("/analises/margem", { params: periodo })).data,
  });
}

export function useGiro(periodo: PeriodoQuery, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, "giro", periodo],
    enabled: habilitado,
    queryFn: async () => (await api.get<GiroResposta>("/analises/giro", { params: periodo })).data,
  });
}

/** `habilitado` só quando o popup de descontos está aberto: a lista completa não vem no resumo. */
export function useDescontos(periodo: PeriodoQuery, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, "descontos", periodo],
    enabled: habilitado,
    queryFn: async () => (await api.get<DescontosResposta>("/analises/descontos", { params: periodo })).data,
  });
}
