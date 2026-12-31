"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Categoria, Produto } from "@borracharia/shared";
import { CartaoProduto } from "@/components/produtos/cartao";
import { montarColunas } from "@/components/produtos/colunas";
import { BuscaProdutos } from "@/components/produtos/filtros-topo";
import { TabelaPlanilha } from "@/components/tabela-planilha";
import type { LinhaProduto } from "@/lib/linhas-produto";
import { filtrarProdutos } from "@/lib/produtos-tabela";

/** Primeiro passo: achar o outro cadastro na mesma tabela de Produtos. Os da mesma categoria vêm antes. */
export function EscolherRepetido({ produto, produtos, categorias }: { produto: Produto; produtos: readonly Produto[]; categorias: readonly Categoria[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const porId = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const outros = useMemo<LinhaProduto[]>(() => {
    const lista = produtos.filter((p) => p.id !== produto.id).map((p) => ({ ...p, faltas: [] }));
    const mesma = (p: Produto) => Number(p.categoriaId === produto.categoriaId);
    return lista.sort((a, b) => mesma(b) - mesma(a));
  }, [produtos, produto.id, produto.categoriaId]);
  const linhas = useMemo(() => filtrarProdutos(outros, { q }), [outros, q]);
  const href = (p: Produto) => `/produtos/${produto.id}/juntar?com=${p.id}`;
  const colunas = useMemo(
    () => montarColunas({ categorias: null, porId, ehDono: true, incompletos: false, href: (p) => `/produtos/${produto.id}/juntar?com=${p.id}` }),
    [porId, produto.id],
  );

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <p className="w-full text-sm text-neutral-600 md:w-auto">Qual é o outro cadastro de <b className="text-neutral-900">{produto.nome}</b>?</p>
        <BuscaProdutos valor={q} onMudar={setQ} />
      </div>
      <div className="-mx-4 flex min-h-0 flex-1 flex-col border-y border-neutral-200 bg-white md:mx-0 md:overflow-hidden md:rounded-xl md:border">
        <TabelaPlanilha
          linhas={linhas}
          colunas={colunas}
          chaveLinha={(p) => p.id}
          itens={{ singular: "produto", plural: "produtos" }}
          vazio="Nenhum produto encontrado."
          aoTocarLinha={(p) => router.push(href(p))}
          cartao={(p) => <CartaoProduto p={p} categoria={porId.get(p.categoriaId)} href={href(p)} />}
        />
      </div>
    </>
  );
}
