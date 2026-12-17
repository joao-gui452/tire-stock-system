"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CancelarVenda, Venda, VendaFiltro, VendaInput, VendaResumo } from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "vendas";

export function useVendas(filtro: VendaFiltro = {}) {
  return useQuery({
    queryKey: [CHAVE, filtro],
    queryFn: async () => (await api.get<VendaResumo[]>("/vendas", { params: filtro })).data,
  });
}

export function useVenda(id: string) {
  return useQuery({ queryKey: [CHAVE, "uma", id], queryFn: async () => (await api.get<Venda>(`/vendas/${id}`)).data });
}

/** Vender e cancelar mexem no estoque: invalida também os produtos (saldo) além das vendas. */
function invalidarVendaEEstoque(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([qc.invalidateQueries({ queryKey: [CHAVE] }), qc.invalidateQueries({ queryKey: ["produtos"] })]);
}

export function useCriarVenda() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: VendaInput) => (await api.post<Venda>("/vendas", input)).data,
    onSuccess: () => invalidarVendaEEstoque(qc),
  });
}

export function useCancelarVenda(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dados: CancelarVenda) => (await api.post<Venda>(`/vendas/${id}/cancelar`, dados)).data,
    onSuccess: () => invalidarVendaEEstoque(qc),
  });
}
