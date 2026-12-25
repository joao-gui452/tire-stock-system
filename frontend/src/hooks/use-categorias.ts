"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Categoria, CategoriaInput, CategoriaPatch } from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "categorias";

/** Todas as categorias (inclusive ocultas), com os atributos, na ordem de exibição. */
export function useCategorias() {
  return useQuery({ queryKey: [CHAVE], queryFn: async () => (await api.get<Categoria[]>("/categorias")).data });
}

/** Renomear a categoria muda o nome nos produtos: as duas listas são recarregadas. */
function invalidar(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([qc.invalidateQueries({ queryKey: [CHAVE] }), qc.invalidateQueries({ queryKey: ["produtos"] })]);
}

export function useCriarCategoria() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CategoriaInput) => (await api.post<Categoria>("/categorias", input)).data,
    onSuccess: () => invalidar(qc),
  });
}

export function useAtualizarCategoria() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: CategoriaPatch }) => (await api.patch<Categoria>(`/categorias/${id}`, patch)).data,
    onSuccess: () => invalidar(qc),
  });
}
