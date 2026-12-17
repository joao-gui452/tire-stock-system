"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Cliente, ClienteDetalhe, ClienteFiltro, ClienteInativo, ClienteInput, ClientePatch, ClienteResumo, DesativarCliente,
} from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "clientes";

export function useClientes(filtro: ClienteFiltro = {}, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, "lista", filtro],
    enabled: habilitado,
    queryFn: async () => (await api.get<ClienteResumo[]>("/clientes", { params: filtro })).data,
  });
}

export function useClientesInativos(dias: number) {
  return useQuery({
    queryKey: [CHAVE, "inativos", dias],
    queryFn: async () => (await api.get<ClienteInativo[]>("/clientes/inativos", { params: { dias } })).data,
  });
}

export function useCliente(id: string) {
  return useQuery({ queryKey: [CHAVE, "um", id], queryFn: async () => (await api.get<ClienteDetalhe>(`/clientes/${id}`)).data });
}

export function useCriarCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ClienteInput) => (await api.post<Cliente>("/clientes", input)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [CHAVE] }),
  });
}

export function useAtualizarCliente(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: ClientePatch) => (await api.patch<Cliente>(`/clientes/${id}`, patch)).data,
    // Nome do cliente aparece nas vendas: atualiza também a lista de vendas.
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: [CHAVE] }), qc.invalidateQueries({ queryKey: ["vendas"] })]),
  });
}

export function useDesativarCliente(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dados: DesativarCliente) => {
      await api.delete(`/clientes/${id}`, { data: dados });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [CHAVE] }),
  });
}
