"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { Categoria } from "@borracharia/shared";
import { TabelaPlanilha, type Coluna } from "@/components/tabela-planilha";
import { COLUNA_CATEGORIA, COLUNA_CUSTO, COLUNA_ESTOQUE, COLUNA_PRECO, LinkProduto } from "@/components/tabela-produtos";
import { Selo } from "@/components/ui";
import { celulaEmFalta, hrefCompletar, type ProdutoIncompleto } from "@/lib/cadastros-incompletos";
import { colunasDasCategorias } from "@/lib/produtos-tabela";

const COLUNA_FALTAS = "faltas";

/** Mesma coluna de /produtos, com "Falta" escrito na célula que precisa ser preenchida. */
function marcarFalta(coluna: Coluna<ProdutoIncompleto>): Coluna<ProdutoIncompleto> {
  return { ...coluna, vazia: (p) => (celulaEmFalta(p, coluna.chave) ? <Selo tom="alerta">Falta</Selo> : null) };
}

function montarColunas(categorias: readonly Categoria[] | null, consulta: string): Array<Coluna<ProdutoIncompleto>> {
  return [
    { chave: "nome", rotulo: "Produto", tipo: "texto", valor: (p) => p.nome, render: (p) => <LinkProduto href={hrefCompletar(p.id, consulta)} nome={p.nome} /> },
    {
      chave: COLUNA_FALTAS, rotulo: "O que falta", tipo: "texto",
      valor: (p) => p.faltas.map((f) => f.rotulo).join(", "),
      valores: (p) => p.faltas.map((f) => f.rotulo),
      render: (p) => <span className="block w-max max-w-56 whitespace-normal text-amber-800">{p.faltas.map((f) => f.rotulo).join(", ")}</span>,
    },
    COLUNA_ESTOQUE,
    marcarFalta(COLUNA_PRECO),
    marcarFalta(COLUNA_CUSTO),
    ...(categorias ? colunasDasCategorias(categorias).map(marcarFalta) : [COLUNA_CATEGORIA]),
  ];
}

/** Tabela de cadastros incompletos de uma aba. `categorias` nulo = aba "Todos". */
export function TabelaIncompletos({ produtos, categorias, consulta, faltas, aoFiltrarFaltas }: {
  produtos: readonly ProdutoIncompleto[];
  categorias: readonly Categoria[] | null;
  /** Query string atual, levada ao produto para voltar à mesma aba e aos mesmos filtros. */
  consulta: string;
  /** Filtro inicial da coluna "O que falta" (vazio = sem filtro). */
  faltas: readonly string[];
  aoFiltrarFaltas: (faltas: readonly string[]) => void;
}) {
  const router = useRouter();
  const colunas = useMemo(() => montarColunas(categorias, consulta), [categorias, consulta]);
  return (
    <TabelaPlanilha
      linhas={produtos}
      colunas={colunas}
      chaveLinha={(p) => p.id}
      filtrosIniciais={{ valores: faltas.length > 0 ? { [COLUNA_FALTAS]: faltas } : {}, faixas: {} }}
      aoMudarFiltros={(f) => aoFiltrarFaltas(f.valores[COLUNA_FALTAS] ?? [])}
      itens={{ singular: "produto", plural: "produtos" }}
      vazio="Nenhum produto encontrado."
      rodape="Toque no produto para completar o cadastro."
      aoTocarLinha={(p) => router.push(hrefCompletar(p.id, consulta))}
    />
  );
}
