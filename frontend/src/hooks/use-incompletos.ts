"use client";

import { useMemo } from "react";
import { useCategorias } from "@/hooks/use-categorias";
import { useProdutos } from "@/hooks/use-produtos";
import { produtosIncompletos } from "@/lib/cadastros-incompletos";

/** Cadastros incompletos (Início e tela usam este mesmo resultado). `incompletos` só existe com tudo carregado. */
export function useIncompletos() {
  const produtos = useProdutos();
  const categorias = useCategorias();
  const incompletos = useMemo(
    () => (produtos.data && categorias.data ? produtosIncompletos(produtos.data, categorias.data) : undefined),
    [produtos.data, categorias.data],
  );
  return { incompletos, categorias: categorias.data, isLoading: produtos.isLoading || categorias.isLoading, isError: produtos.isError || categorias.isError };
}
