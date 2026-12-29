"use client";

import { useMemo, useState } from "react";
import type { MargemProduto } from "@borracharia/shared";
import { IconeSemCusto, LegendaSemCusto } from "@/components/icone-sem-custo";
import { TabelaPlanilha, type Coluna } from "@/components/tabela-planilha";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";
import {
  COLUNA_DA_METRICA, montarLinhas, tipoPorId, totaisPorTipo, totalizar,
  type LinhaTabela, type Metrica, type Tipo, type TipoId, type Totais,
} from "@/lib/tabela-analise";

/** Colunas do tipo: Produto, (Categoria só no resumo), atributos do tipo e os números. */
function colunasDoTipo(tipo: Tipo): Array<Coluna<LinhaTabela>> {
  return [
    { chave: "nome", rotulo: "Produto", tipo: "texto", longa: true, valor: (l) => l.nome, classe: () => "font-medium", render: (l) => <>{l.nome}{l.semCusto ? <> <IconeSemCusto /></> : null}</> },
    ...(tipo.id === "resumo" ? [{ chave: "categoria", rotulo: "Categoria", tipo: "texto" as const, valor: (l: LinhaTabela) => l.categoria }] : []),
    ...tipo.atributos.map((a): Coluna<LinhaTabela> => ({
      chave: `attr:${a.chave}`, rotulo: a.rotulo, tipo: "texto", sufixo: a.sufixo,
      valor: (l) => l.atributos[a.chave] ?? null,
      ordem: a.ordem ? (l) => a.ordem?.(l.nome) ?? null : undefined,
    })),
    { chave: "unidades", rotulo: "Vendas (un)", tipo: "numero", valor: (l) => l.unidades, total: (v) => totalizar(v).unidades },
    { chave: "receita", rotulo: "Faturamento", tipo: "moeda", valor: (l) => l.receita, total: (v) => formatarMoeda(totalizar(v).receita) },
    { chave: "lucro", rotulo: "Lucro", tipo: "moeda", valor: (l) => l.lucro, classe: (l) => cn("font-semibold", l.lucro < 0 ? "text-red-700" : "text-emerald-700"), total: (v) => formatarMoeda(totalizar(v).lucro) },
    { chave: "margem", rotulo: "Margem", tipo: "percentual", valor: (l) => l.margem, total: (v) => formatarPercentual(totalizar(v).margem) },
  ];
}

function valorDaMetrica(t: Totais, m: Metrica): string {
  switch (m) {
    case "faturamento": return formatarMoeda(t.receita);
    case "lucro": return formatarMoeda(t.lucro);
    case "margem": return formatarPercentual(t.margem);
    case "vendas": return `${t.unidades} un`;
  }
}

/**
 * Conteúdo do popup: uma fileira de blocos (Resumo + um por tipo de produto) e, embaixo, a tabela do
 * bloco escolhido. Cada tipo tem colunas e filtros próprios (pneu → medida, bateria → amperagem…);
 * só o Resumo mistura tudo.
 */
export function TabelaAnalise({ produtos, metrica }: { produtos: readonly MargemProduto[]; metrica: Metrica }) {
  const [tipoId, setTipoId] = useState<TipoId>("resumo");
  const blocos = useMemo(() => totaisPorTipo(produtos), [produtos]);
  // Se os dados mudarem (outro período) e o tipo escolhido sumir, volta ao resumo.
  const tipoAtivo = blocos.some((b) => b.tipo.id === tipoId) ? tipoId : "resumo";

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-neutral-200 bg-neutral-50 px-3 py-2" role="tablist" aria-label="Tipo de produto">
        {blocos.map(({ tipo, totais }) => {
          const ativo = tipo.id === tipoAtivo;
          return (
            <button
              key={tipo.id}
              role="tab"
              aria-selected={ativo}
              onClick={() => setTipoId(tipo.id)}
              className={cn(
                "flex min-w-[7.5rem] shrink-0 flex-col items-start rounded-xl border p-2 text-left transition active:scale-[0.97] motion-reduce:active:scale-100",
                ativo ? "border-marca bg-marca text-white shadow" : "border-neutral-300 bg-white text-neutral-800 active:bg-neutral-100",
              )}
            >
              <span className="text-sm font-bold">{tipo.rotulo}</span>
              <span className={cn("text-base font-extrabold", ativo ? "text-white" : "text-neutral-900")}>{valorDaMetrica(totais, metrica)}</span>
              <span className={cn("text-xs", ativo ? "text-white" : "text-neutral-500")}>{totais.linhas} produtos · {totais.unidades} un</span>
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1">
        {/* key: ao trocar de tipo a tabela recomeça com filtros e ordem do zero */}
        <TabelaDoTipo key={tipoAtivo} produtos={produtos} tipo={tipoPorId(tipoAtivo)} metrica={metrica} />
      </div>
    </div>
  );
}

/** Tabela de produtos de um tipo: só a configuração de colunas em cima da TabelaPlanilha genérica. */
function TabelaDoTipo({ produtos, tipo, metrica }: { produtos: readonly MargemProduto[]; tipo: Tipo; metrica: Metrica }) {
  const linhas = useMemo(() => montarLinhas(produtos, tipo), [produtos, tipo]);
  const colunas = useMemo(() => colunasDoTipo(tipo), [tipo]);
  return (
    <TabelaPlanilha
      linhas={linhas}
      colunas={colunas}
      chaveLinha={(l) => l.produtoId}
      ordemInicial={{ chave: COLUNA_DA_METRICA[metrica], dir: "desc" }}
      itens={{ singular: "produto", plural: "produtos" }}
      vazio="Nenhum produto com esses filtros."
      rodape={<LegendaSemCusto>tem venda sem custo cadastrado (fora da margem).</LegendaSemCusto>}
    />
  );
}
