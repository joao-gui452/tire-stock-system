"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Compra, CompraConfirmar, CompraPrevia, CompraResumo, Fornecedor } from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "compras";

export function useCompras() {
  return useQuery({ queryKey: [CHAVE], queryFn: async () => (await api.get<CompraResumo[]>("/compras")).data });
}

export function useFornecedores() {
  return useQuery({ queryKey: ["fornecedores"], queryFn: async () => (await api.get<Fornecedor[]>("/fornecedores")).data });
}

/** Prévia: só interpreta o texto, não grava nada. */
export function useInterpretarCompra() {
  return useMutation({ mutationFn: async (texto: string) => (await api.post<CompraPrevia>("/compras/interpretar", { texto })).data });
}

/** Confirmar mexe no estoque e pode mudar custo: invalida compras e produtos. */
export function useConfirmarCompra() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CompraConfirmar) => (await api.post<Compra>("/compras/confirmar", input)).data,
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: [CHAVE] }), qc.invalidateQueries({ queryKey: ["produtos"] })]),
  });
}
