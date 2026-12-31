"use client";

import { useMemo, useState } from "react";
import type { CaracteristicasProduto, Categoria, DescontoLinha, GiroItem, MargemCategoria } from "@borracharia/shared";
import { AbasProdutos } from "@/components/produtos/abas";
import { TabelaPlanilha, type Coluna, type TabelaPlanilhaProps } from "@/components/tabela-planilha";
import { acharAba, produtosDaAba } from "@/lib/categorias";
import { colunasDaAba } from "@/lib/produtos-tabela";
import { abasComLinhas, ordenarColunas } from "@/lib/tabela-analise";
import { cn, formatarData, formatarMoeda, formatarPercentual } from "@/lib/utils";
import { agruparMotivos, percentualDesconto, somar, type MotivoAgrupado } from "@/lib/tabelas-paineis";

/** Tabela com as abas de Produtos em cima: cada aba traz as colunas das próprias categorias. */
function TabelaPorCategoria<T extends CaracteristicasProduto>({ linhas, categorias, nome, numeros, ...tabela }: Omit<TabelaPlanilhaProps<T>, "colunas"> & {
  categorias: readonly Categoria[];
  nome: Coluna<T>;
  numeros: ReadonlyArray<Coluna<T>>;
}) {
  const [tipo, setTipo] = useState<string | null>(null);
  const abas = useMemo(() => abasComLinhas(categorias, linhas), [categorias, linhas]);
  const aba = acharAba(abas, tipo);
  const daAba = useMemo(() => produtosDaAba(linhas, aba), [linhas, aba]);
  const colunas = useMemo(() => ordenarColunas(nome, colunasDaAba<T>(aba?.categorias ?? null), numeros), [aba, nome, numeros]);
  return (
    <div className="flex h-full flex-col">
      <AbasProdutos abas={abas} aba={aba} produtos={linhas} onEscolher={(a) => setTipo(a?.id ?? null)} />
      <div className="min-h-0 flex-1"><TabelaPlanilha key={aba?.id ?? "todos"} {...tabela} linhas={daAba} colunas={colunas} /></div>
    </div>
  );
}

// ─── Descontos ─────────────────────────────────────────────────────────

const COLUNAS_MOTIVOS: ReadonlyArray<Coluna<MotivoAgrupado>> = [
  { chave: "motivo", rotulo: "Motivo", tipo: "texto", longa: true, valor: (m) => m.motivo, classe: () => "font-medium" },
  { chave: "vezes", rotulo: "Vezes", tipo: "numero", valor: (m) => m.vezes, total: (v) => somar(v.map((m) => m.vezes)) },
  { chave: "unidades", rotulo: "Unidades", tipo: "numero", valor: (m) => m.unidades, total: (v) => somar(v.map((m) => m.unidades)) },
  { chave: "valor", rotulo: "Desconto total", tipo: "moeda", valor: (m) => m.valor, classe: () => "font-semibold text-red-700", total: (v) => formatarMoeda(somar(v.map((m) => m.valor))) },
  { chave: "pct", rotulo: "% sobre a tabela", tipo: "percentual", valor: (m) => percentualDesconto(m.valor, m.valorTabela) },
];

const PRODUTO_VENDIDO: Coluna<DescontoLinha> = { chave: "produto", rotulo: "Produto", tipo: "texto", longa: true, valor: (l) => l.produto, classe: () => "font-medium" };
const COLUNAS_VENDAS: ReadonlyArray<Coluna<DescontoLinha>> = [
  { chave: "data", rotulo: "Data", tipo: "texto", valor: (l) => formatarData(l.data), ordem: (l) => Date.parse(l.data) },
  { chave: "motivo", rotulo: "Motivo", tipo: "texto", longa: true, valor: (l) => l.motivo },
  { chave: "quantidade", rotulo: "Qtd", tipo: "numero", valor: (l) => l.quantidade, total: (v) => somar(v.map((l) => l.quantidade)) },
  { chave: "tabela", rotulo: "Preço de tabela", tipo: "moeda", valor: (l) => l.precoTabela },
  { chave: "cobrado", rotulo: "Preço cobrado", tipo: "moeda", valor: (l) => l.precoCobrado },
  { chave: "desconto", rotulo: "Desconto", tipo: "moeda", valor: (l) => l.desconto, classe: () => "font-semibold text-red-700", total: (v) => formatarMoeda(somar(v.map((l) => l.desconto))) },
];

export function TabelaDescontos({ linhas, categorias }: { linhas: readonly DescontoLinha[]; categorias: readonly Categoria[] }) {
  const [aba, setAba] = useState<"motivos" | "vendas">("motivos");
  const motivos = useMemo(() => agruparMotivos(linhas), [linhas]);
  const abas = [{ id: "motivos", rotulo: `Por motivo (${motivos.length})` }, { id: "vendas", rotulo: `Vendas com desconto (${linhas.length})` }] as const;
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-neutral-200 bg-neutral-50 px-3 py-2" role="tablist" aria-label="Visão dos descontos">
        {abas.map((a) => (
          <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
            className={cn("min-h-10 shrink-0 rounded-xl border px-3 text-sm font-bold transition active:scale-[0.97] motion-reduce:active:scale-100", aba === a.id ? "border-marca bg-marca text-white" : "border-neutral-300 bg-white text-neutral-800")}>
            {a.rotulo}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {aba === "motivos" ? (
          <TabelaPlanilha key="motivos" linhas={motivos} colunas={COLUNAS_MOTIVOS} chaveLinha={(m) => m.motivo.toLocaleLowerCase("pt-BR")}
            ordemInicial={{ chave: "valor", dir: "desc" }} itens={{ singular: "motivo", plural: "motivos" }} vazio="Nenhum desconto no período." />
        ) : (
          <TabelaPorCategoria key="vendas" linhas={linhas} categorias={categorias} nome={PRODUTO_VENDIDO} numeros={COLUNAS_VENDAS} chaveLinha={(l) => `${l.vendaId}:${l.produtoId}:${l.precoCobrado}:${l.motivo}`}
            ordemInicial={{ chave: "data", dir: "desc" }} itens={{ singular: "venda", plural: "vendas" }} vazio="Nenhum desconto no período." />
        )}
      </div>
    </div>
  );
}

// ─── Lucro por categoria ───────────────────────────────────────────────

const COLUNAS_CATEGORIA: ReadonlyArray<Coluna<MargemCategoria & { produtos: number }>> = [
  { chave: "categoria", rotulo: "Categoria", tipo: "texto", valor: (c) => c.categoria, classe: () => "font-medium" },
  { chave: "produtos", rotulo: "Produtos", tipo: "numero", valor: (c) => c.produtos, total: (v) => somar(v.map((c) => c.produtos)) },
  { chave: "unidades", rotulo: "Unidades", tipo: "numero", valor: (c) => c.unidades, total: (v) => somar(v.map((c) => c.unidades)) },
  { chave: "receita", rotulo: "Faturamento", tipo: "moeda", valor: (c) => c.receita, total: (v) => formatarMoeda(somar(v.map((c) => c.receita))) },
  { chave: "lucro", rotulo: "Lucro", tipo: "moeda", valor: (c) => c.lucro, classe: (c) => cn("font-semibold", c.lucro < 0 ? "text-red-700" : "text-emerald-700"), total: (v) => formatarMoeda(somar(v.map((c) => c.lucro))) },
  { chave: "margem", rotulo: "Margem", tipo: "percentual", valor: (c) => c.margem, render: (c) => formatarPercentual(c.margem) },
  { chave: "semCusto", rotulo: "Receita sem custo", tipo: "moeda", valor: (c) => c.receitaSemCusto, classe: (c) => (c.receitaSemCusto > 0 ? "text-amber-700" : undefined), total: (v) => formatarMoeda(somar(v.map((c) => c.receitaSemCusto))) },
];

export function TabelaCategorias({ categorias, produtosPorCategoria }: { categorias: readonly MargemCategoria[]; produtosPorCategoria: Readonly<Record<string, number>> }) {
  const linhas = useMemo(() => categorias.map((c) => ({ ...c, produtos: produtosPorCategoria[c.categoria] ?? 0 })), [categorias, produtosPorCategoria]);
  return (
    <TabelaPlanilha linhas={linhas} colunas={COLUNAS_CATEGORIA} chaveLinha={(c) => c.categoria}
      ordemInicial={{ chave: "lucro", dir: "desc" }} itens={{ singular: "categoria", plural: "categorias" }} vazio="Sem vendas no período."
      rodape="Receita sem custo = vendas de itens sem custo cadastrado (fora da margem)." />
  );
}

// ─── Dinheiro parado ───────────────────────────────────────────────────

const PRODUTO_EM_ESTOQUE: Coluna<GiroItem> = { chave: "nome", rotulo: "Produto", tipo: "texto", longa: true, valor: (i) => i.nome, classe: () => "font-medium" };
const COLUNAS_GIRO: ReadonlyArray<Coluna<GiroItem>> = [
  { chave: "situacao", rotulo: "Situação", tipo: "texto", valor: (i) => (i.parado ? "Parado" : "Vendeu") },
  { chave: "estoque", rotulo: "Estoque (un)", tipo: "numero", valor: (i) => i.saldo, total: (v) => somar(v.map((i) => i.saldo)) },
  { chave: "vendidas", rotulo: "Vendidas no período", tipo: "numero", valor: (i) => i.unidadesVendidas, total: (v) => somar(v.map((i) => i.unidadesVendidas)) },
  { chave: "giro", rotulo: "Giro", tipo: "numero", valor: (i) => (i.giro === null ? null : Math.round(i.giro * 100) / 100) },
  { chave: "cobertura", rotulo: "Dias de estoque", tipo: "numero", valor: (i) => (i.diasCobertura === null ? null : Math.round(i.diasCobertura)) },
  { chave: "capital", rotulo: "Capital parado", tipo: "moeda", valor: (i) => i.capitalParado, classe: () => "font-semibold text-amber-700", total: (v) => formatarMoeda(somar(v.map((i) => i.capitalParado ?? 0))) },
];

export function TabelaParados({ itens, categorias }: { itens: readonly GiroItem[]; categorias: readonly Categoria[] }) {
  return (
    <TabelaPorCategoria linhas={itens} categorias={categorias} nome={PRODUTO_EM_ESTOQUE} numeros={COLUNAS_GIRO} chaveLinha={(i) => i.produtoId}
      ordemInicial={{ chave: "capital", dir: "desc" }} itens={{ singular: "produto", plural: "produtos" }} vazio="Nenhum produto com esses filtros."
      rodape="Capital parado = estoque × custo de quem tem estoque e não vendeu no período. Filtre a situação “Parado” para ver só eles." />
  );
}
