"use client";

import { useMemo, useState } from "react";
import type { Categoria, MargemProduto } from "@borracharia/shared";
import { IconeSemCusto, LegendaSemCusto } from "@/components/icone-sem-custo";
import { TabelaPlanilha, type Coluna } from "@/components/tabela-planilha";
import { acharAba, produtosDaAba } from "@/lib/categorias";
import { colunasDaAba } from "@/lib/produtos-tabela";
import { COLUNA_DA_METRICA, abasComLinhas, ordenarColunas, totalizar, type Metrica, type Totais } from "@/lib/tabela-analise";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";

const NOME: Coluna<MargemProduto> = { chave: "nome", rotulo: "Produto", tipo: "texto", longa: true, valor: (l) => l.nome, classe: () => "font-medium", render: (l) => <>{l.nome}{l.semCusto ? <> <IconeSemCusto /></> : null}</> };
const NUMEROS: ReadonlyArray<Coluna<MargemProduto>> = [
  { chave: "unidades", rotulo: "Vendas (un)", tipo: "numero", valor: (l) => l.unidades, total: (v) => totalizar(v).unidades },
  { chave: "receita", rotulo: "Faturamento", tipo: "moeda", valor: (l) => l.receita, total: (v) => formatarMoeda(totalizar(v).receita) },
  { chave: "lucro", rotulo: "Lucro", tipo: "moeda", valor: (l) => l.lucro, classe: (l) => cn("font-semibold", l.lucro < 0 ? "text-red-700" : "text-emerald-700"), total: (v) => formatarMoeda(totalizar(v).lucro) },
  { chave: "margem", rotulo: "Margem", tipo: "percentual", valor: (l) => l.margem, total: (v) => formatarPercentual(totalizar(v).margem) },
];

function valorDaMetrica(t: Totais, m: Metrica): string {
  switch (m) {
    case "faturamento": return formatarMoeda(t.receita);
    case "lucro": return formatarMoeda(t.lucro);
    case "margem": return formatarPercentual(t.margem);
    case "vendas": return `${t.unidades} un`;
  }
}

/**
 * Conteúdo do popup: uma fileira de blocos (Resumo + um por aba de Produtos) e, embaixo, a tabela do bloco
 * escolhido, com as colunas da categoria (pneu → medida, bateria → amperagem…). Só o Resumo mistura tudo.
 */
export function TabelaAnalise({ produtos, categorias, metrica }: { produtos: readonly MargemProduto[]; categorias: readonly Categoria[]; metrica: Metrica }) {
  const [tipo, setTipo] = useState<string | null>(null);
  const abas = useMemo(() => abasComLinhas(categorias, produtos), [categorias, produtos]);
  // Se os dados mudarem (outro período) e a aba escolhida sumir, volta ao resumo.
  const aba = acharAba(abas, tipo);
  const linhas = useMemo(() => produtosDaAba(produtos, aba), [produtos, aba]);
  const colunas = useMemo(() => ordenarColunas(NOME, colunasDaAba<MargemProduto>(aba?.categorias ?? null), NUMEROS), [aba]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-neutral-200 bg-neutral-50 px-3 py-2" role="tablist" aria-label="Tipo de produto">
        {[null, ...abas].map((a) => {
          const ativo = a === aba;
          const totais = totalizar(produtosDaAba(produtos, a));
          return (
            <button
              key={a?.id ?? "resumo"}
              role="tab"
              aria-selected={ativo}
              onClick={() => setTipo(a?.id ?? null)}
              className={cn(
                "flex min-w-[7.5rem] shrink-0 flex-col items-start rounded-xl border p-2 text-left transition active:scale-[0.97] motion-reduce:active:scale-100",
                ativo ? "border-marca bg-marca text-white shadow" : "border-neutral-300 bg-white text-neutral-800 active:bg-neutral-100",
              )}
            >
              <span className="text-sm font-bold">{a?.rotulo ?? "Resumo"}</span>
              <span className={cn("text-base font-extrabold", ativo ? "text-white" : "text-neutral-900")}>{valorDaMetrica(totais, metrica)}</span>
              <span className={cn("text-xs", ativo ? "text-white" : "text-neutral-500")}>{totais.linhas} {totais.linhas === 1 ? "produto" : "produtos"} · {totais.unidades} un</span>
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1">
        {/* key: ao trocar de aba a tabela recomeça com filtros e ordem do zero */}
        <TabelaPlanilha
          key={aba?.id ?? "resumo"}
          linhas={linhas}
          colunas={colunas}
          chaveLinha={(l) => l.produtoId}
          ordemInicial={{ chave: COLUNA_DA_METRICA[metrica], dir: "desc" }}
          itens={{ singular: "produto", plural: "produtos" }}
          vazio="Nenhum produto com esses filtros."
          rodape={<LegendaSemCusto>tem venda sem custo cadastrado (fora da margem).</LegendaSemCusto>}
        />
      </div>
    </div>
  );
}
