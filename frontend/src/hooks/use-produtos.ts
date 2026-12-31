"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MovimentoLote, Movimento, Produto, ProdutoFiltro, ProdutoInput, ProdutoLote, ProdutoLoteResposta, ProdutoPatch } from "@borracharia/shared";
import { api } from "@/lib/api-client";

const CHAVE = "produtos";

/** As análises mostram nome, categoria e características do cadastro de hoje. */
function invalidarProdutosEAnalises(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([qc.invalidateQueries({ queryKey: [CHAVE] }), qc.invalidateQueries({ queryKey: ["analises"] })]);
}

/** As categorias trazem o total de produtos, que muda ao cadastrar ou trocar a categoria. */
function invalidarProdutosECategorias(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([invalidarProdutosEAnalises(qc), qc.invalidateQueries({ queryKey: ["categorias"] })]);
}

export function useProdutos(filtro: ProdutoFiltro = {}) {
  return useQuery({
    queryKey: [CHAVE, filtro],
    queryFn: async () => (await api.get<Produto[]>("/produtos", { params: filtro })).data,
  });
}

export function useProduto(id: string) {
  return useQuery({ queryKey: [CHAVE, "um", id], queryFn: async () => (await api.get<Produto>(`/produtos/${id}`)).data });
}

export function useMovimentos(id: string) {
  return useQuery({ queryKey: [CHAVE, "movimentos", id], queryFn: async () => (await api.get<Movimento[]>(`/produtos/${id}/movimentos`)).data });
}

export function useCriarProduto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProdutoInput) => (await api.post<Produto>("/produtos", input)).data,
    onSuccess: () => invalidarProdutosECategorias(qc),
  });
}

export function useAtualizarProduto(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: ProdutoPatch) => (await api.patch<Produto>(`/produtos/${id}`, patch)).data,
    onSuccess: () => invalidarProdutosECategorias(qc),
  });
}

/** Também recarrega quando o lote é recusado: conflito quer dizer que a lista na tela está velha. */
export function useAtualizarProdutosEmLote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (lote: ProdutoLote) => (await api.patch<ProdutoLoteResposta>("/produtos/lote", lote)).data,
    onSettled: () => invalidarProdutosEAnalises(qc),
  });
}

export function useRegistrarMovimentos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (lote: MovimentoLote) => (await api.post<{ registrados: number }>("/estoque/movimentos", lote)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [CHAVE] }),
  });
}
