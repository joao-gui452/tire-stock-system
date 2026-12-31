"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DesfazerJuncao, DesfazerJuncaoResposta, JuncaoProduto, JuntarProdutos, Produto } from "@borracharia/shared";
import { api } from "@/lib/api-client";

/** Dentro de "produtos": recarrega junto quando o estoque ou o cadastro muda. */
export function useJuncao(id: string) {
  return useQuery({ queryKey: ["produtos", "juncao", id], queryFn: async () => (await api.get<JuncaoProduto>(`/produtos/${id}/juncao`)).data });
}

/**
 * Juntar mexe em produtos, vendas por produto, análises, clientes e categorias: recarrega tudo. Também quando é
 * recusado, porque a recusa costuma dizer que o que está na tela ficou velho.
 */
function useGravar<Pedido, Resposta>(caminho: (p: Pedido) => string, corpo: (p: Pedido) => object) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: Pedido) => (await api.post<Resposta>(caminho(p), corpo(p))).data,
    onSettled: () => qc.invalidateQueries(),
  });
}

export const useJuntarProdutos = () =>
  useGravar<{ ficaId: string; pedido: JuntarProdutos }, Produto>((p) => `/produtos/${p.ficaId}/juntar`, (p) => p.pedido);

export const useDesfazerJuncao = (saiId: string) =>
  useGravar<DesfazerJuncao, DesfazerJuncaoResposta>(() => `/produtos/${saiId}/desfazer-juncao`, (p) => p);
