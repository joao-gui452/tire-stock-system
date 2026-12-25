"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Categoria, Produto } from "@borracharia/shared";
import { TabelaPlanilha, type Coluna } from "@/components/tabela-planilha";
import { Selo } from "@/components/ui";
import { colunasDasCategorias } from "@/lib/produtos-tabela";
import { cn } from "@/lib/utils";

function SeloEstoque({ p }: { p: Produto }) {
  if (p.saldo <= 0) return <Selo tom="perigo">Zerado</Selo>;
  if (p.saldo <= p.estoqueMinimo) return <Selo tom="alerta">Baixo</Selo>;
  return null;
}

export const COLUNA_ESTOQUE: Coluna<Produto> = {
  chave: "estoque", rotulo: "Estoque", tipo: "numero", valor: (p) => p.saldo,
  classe: (p) => cn("font-bold", p.saldo <= 0 ? "bg-red-50 text-red-700" : p.saldo <= p.estoqueMinimo && "bg-amber-50 text-amber-800"),
  render: (p) => <span className="inline-flex items-center gap-2"><SeloEstoque p={p} />{p.saldo}</span>,
};
export const COLUNA_CATEGORIA: Coluna<Produto> = { chave: "categoria", rotulo: "Categoria", tipo: "texto", valor: (p) => p.categoria };
export const COLUNA_PRECO: Coluna<Produto> = { chave: "preco", rotulo: "Preço", tipo: "moeda", valor: (p) => p.precoTabela };
export const COLUNA_CUSTO: Coluna<Produto> = { chave: "custo", rotulo: "Custo", tipo: "moeda", valor: (p) => p.custo };

/** Nome do produto como link: é o caminho do teclado (tocar na linha é só o atalho). */
export function LinkProduto({ href, nome }: { href: string; nome: string }) {
  return <Link href={href} className="-my-1.5 flex min-h-11 items-center font-semibold text-marca-escuro underline-offset-2 hover:underline">{nome}</Link>;
}

function montarColunas(categorias: readonly Categoria[] | null, ehDono: boolean, href: (p: Produto) => string): Array<Coluna<Produto>> {
  return [
    {
      chave: "nome", rotulo: "Produto", tipo: "texto", valor: (p) => p.nome,
      render: (p) => (
        <span className="flex items-center gap-2">
          <LinkProduto href={href(p)} nome={p.nome} />
          {p.pendencias.length > 0 ? <Selo tom="alerta">Falta {p.pendencias.map((x) => (x === "CUSTO" ? "custo" : "preço")).join(" e ")}</Selo> : null}
        </span>
      ),
    },
    ...(categorias ? colunasDasCategorias(categorias) : [COLUNA_CATEGORIA]),
    COLUNA_ESTOQUE,
    { chave: "minimo", rotulo: "Mínimo", tipo: "numero", valor: (p) => p.estoqueMinimo },
    COLUNA_PRECO,
    ...(ehDono
      ? [
          COLUNA_CUSTO,
          { chave: "margem", rotulo: "Margem", tipo: "percentual" as const, valor: (p: Produto) => p.margem },
        ]
      : []),
  ];
}

/** Tabela de produtos de uma aba. `categorias` nulo = aba "Todos": só as colunas comuns. */
export function TabelaProdutos({ produtos, categorias, ehDono, consulta }: {
  produtos: readonly Produto[];
  categorias: readonly Categoria[] | null;
  ehDono: boolean;
  /** Query string atual ("?tipo=…" ou ""), levada ao produto para o Voltar cair na mesma aba. */
  consulta: string;
}) {
  const router = useRouter();
  const colunas = useMemo(() => montarColunas(categorias, ehDono, (p) => `/produtos/${p.id}${consulta}`), [categorias, ehDono, consulta]);
  return (
    <TabelaPlanilha
      linhas={produtos}
      colunas={colunas}
      chaveLinha={(p) => p.id}
      itens={{ singular: "produto", plural: "produtos" }}
      vazio="Nenhum produto encontrado."
      aoTocarLinha={(p) => router.push(`/produtos/${p.id}${consulta}`)}
    />
  );
}
