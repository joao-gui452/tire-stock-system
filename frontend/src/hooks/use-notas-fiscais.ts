"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ItemNotaPatch, Nota, NotaPatch, NotaResumo, SugestoesItemNota } from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "notas-fiscais";

export function useNotas(habilitado: boolean) {
  return useQuery({ queryKey: [CHAVE], queryFn: async () => (await api.get<NotaResumo[]>("/notas-fiscais")).data, enabled: habilitado });
}

export function useNota(id: string, habilitado: boolean) {
  return useQuery({ queryKey: [CHAVE, id], queryFn: async () => (await api.get<Nota>(`/notas-fiscais/${id}`)).data, enabled: habilitado });
}

export function useSugestoesItem(id: string, nItem: number) {
  return useQuery({ queryKey: [CHAVE, id, "sugestoes", nItem], queryFn: async () => (await api.get<SugestoesItemNota>(`/notas-fiscais/${id}/itens/${nItem}/sugestoes`)).data });
}

/** Só abre a revisão: não mexe no estoque. */
export function useEnviarNota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (xml: string) => (await api.post<Nota>("/notas-fiscais", { xml }, { timeout: 60_000 })).data,
    onSettled: () => qc.invalidateQueries({ queryKey: [CHAVE], exact: true }),
  });
}

/** Toda mudança devolve a nota inteira recalculada: troca direto no cache, sem buscar de novo. */
function useMudarNota<T>(id: string, enviar: (dados: T) => Promise<Nota>, depois?: (qc: ReturnType<typeof useQueryClient>) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: enviar,
    onSuccess: async (nota) => {
      qc.setQueryData([CHAVE, id], nota);
      await Promise.all([qc.invalidateQueries({ queryKey: [CHAVE], exact: true }), depois?.(qc)]);
    },
    // Recusa pode significar que a nota mudou em outra aba: busca o estado atual.
    onError: () => qc.invalidateQueries({ queryKey: [CHAVE, id], exact: true }),
  });
}

export const useAtualizarNota = (id: string) => useMudarNota(id, async (patch: NotaPatch) => (await api.patch<Nota>(`/notas-fiscais/${id}`, patch)).data);

export const useAtualizarItemNota = (id: string) =>
  useMudarNota(id, async ({ nItem, patch }: { nItem: number; patch: ItemNotaPatch }) => (await api.patch<Nota>(`/notas-fiscais/${id}/itens/${nItem}`, patch)).data);

export const useDescartarNota = (id: string) => useMudarNota(id, async (motivo: string) => (await api.post<Nota>(`/notas-fiscais/${id}/descartar`, { motivo })).data);

/** Confirmar mexe em estoque, custo, produtos e fornecedores: tudo isso é recarregado. */
export const useConfirmarNota = (id: string) =>
  useMudarNota(
    id,
    async (motivo: string) => (await api.post<Nota>(`/notas-fiscais/${id}/confirmar`, { motivo }, { timeout: 60_000 })).data,
    (qc) => Promise.all(["produtos", "categorias", "compras", "fornecedores"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  );
