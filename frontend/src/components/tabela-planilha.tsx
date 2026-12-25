"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";
import {
  FILTROS_VAZIOS, colunaFiltrada, ehNumerica, filtrar, ordenar, temFiltro, valoresDaColuna,
  type ColunaDados, type Direcao, type Faixa, type Filtros,
} from "@/lib/tabela-planilha";
import { MenuFiltroColuna } from "@/components/filtro-coluna";

/** Coluna da tabela: os dados (`ColunaDados`) mais o jeito de mostrar a célula. */
export interface Coluna<T> extends ColunaDados<T> {
  /** Alinhamento; padrão: números à direita, texto à esquerda. */
  alinhamento?: "esquerda" | "direita";
  /** Célula personalizada; padrão: formata conforme `tipo` (moeda, percentual…). */
  render?: (linha: T) => ReactNode;
  /** O que mostrar na célula sem valor; padrão (ou null): um traço. */
  vazia?: (linha: T) => ReactNode;
  /** Classes extras da célula (ex.: cor do lucro). */
  classe?: (linha: T) => string | undefined;
  /** Unidade mostrada junto do valor na lista de filtro (ex.: ' A', '"'). */
  sufixo?: string;
  /** Célula da linha de totais, calculada sobre as linhas visíveis. */
  total?: (visiveis: readonly T[]) => ReactNode;
}

export interface TabelaPlanilhaProps<T> {
  linhas: readonly T[];
  colunas: readonly Coluna<T>[];
  /** Chave estável de cada linha (React key). */
  chaveLinha: (linha: T) => string;
  /** Ordenação inicial (chave de uma coluna). */
  ordemInicial?: { chave: string; dir: Direcao };
  /** Filtros ao abrir a tabela (ex.: guardados na URL). */
  filtrosIniciais?: Filtros;
  aoMudarFiltros?: (filtros: Filtros) => void;
  /** Como chamar os itens em "X de Y …" e no total (padrão: item/itens). */
  itens?: { singular: string; plural: string };
  /** Mensagem quando nenhuma linha passa pelos filtros. */
  vazio?: string;
  /** Nota fixa embaixo da tabela. */
  rodape?: ReactNode;
  /** Toque em qualquer ponto da linha. É um atalho: ofereça também um link/botão numa célula para o teclado. */
  aoTocarLinha?: (linha: T) => void;
}

const CELULA = "border border-neutral-200 px-2 py-1.5";
const ITENS_PADRAO = { singular: "item", plural: "itens" };

function formatarCelula<T>(col: Coluna<T>, l: T): ReactNode {
  const v = col.valor(l);
  if (v === null || v === undefined || v === "") return col.vazia?.(l) ?? <span className="text-neutral-300">—</span>;
  if (typeof v === "number") {
    if (col.tipo === "moeda") return formatarMoeda(v);
    if (col.tipo === "percentual") return formatarPercentual(v);
  }
  return `${v}${col.sufixo ?? ""}`;
}

/**
 * Tabela no estilo planilha: cabeçalho fixo com filtro em cada coluna (▾), nº de linha, grade,
 * ordenação, linha de totais opcional e contagem "X de Y". Genérica: serve a qualquer painel.
 */
export function TabelaPlanilha<T>({ linhas, colunas, chaveLinha, ordemInicial, filtrosIniciais = FILTROS_VAZIOS, aoMudarFiltros, itens = ITENS_PADRAO, vazio = "Nada com esses filtros.", rodape, aoTocarLinha }: TabelaPlanilhaProps<T>) {
  const [filtros, setFiltros] = useState<Filtros>(filtrosIniciais);
  const [ordem, setOrdem] = useState<{ chave: string; dir: Direcao } | null>(ordemInicial ?? null);
  const [aberto, setAberto] = useState<string | null>(null);
  const fechar = useCallback(() => setAberto(null), []);

  const colunaOrdem = ordem ? colunas.find((c) => c.chave === ordem.chave) : undefined;
  const visiveis = useMemo(() => {
    const filtradas = filtrar(linhas, colunas, filtros);
    return ordem && colunaOrdem ? ordenar(filtradas, colunaOrdem, ordem.dir) : filtradas;
  }, [linhas, colunas, filtros, ordem, colunaOrdem]);

  const temTotais = colunas.some((c) => c.total);
  const rotuloItens = (n: number) => (n === 1 ? itens.singular : itens.plural);
  const ordenaPor = (chave: string, dir: Direcao) => setOrdem({ chave, dir });
  const alternaOrdem = (col: Coluna<T>) =>
    setOrdem((o) => (o?.chave === col.chave ? { chave: col.chave, dir: o.dir === "desc" ? "asc" : "desc" } : { chave: col.chave, dir: ehNumerica(col.tipo) ? "desc" : "asc" }));
  const mudaFiltros = (novos: Filtros) => {
    setFiltros(novos);
    aoMudarFiltros?.(novos);
  };
  const mudaValores = (chave: string, v: readonly string[] | undefined) => {
    const valores = { ...filtros.valores };
    if (v === undefined) delete valores[chave]; else valores[chave] = v;
    mudaFiltros({ ...filtros, valores });
  };
  const mudaFaixa = (chave: string, faixa: Faixa | undefined) => {
    const faixas = { ...filtros.faixas };
    if (faixa === undefined) delete faixas[chave]; else faixas[chave] = faixa;
    mudaFiltros({ ...filtros, faixas });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-600">
        <span>{visiveis.length} de {linhas.length} {rotuloItens(linhas.length)}</span>
        {temFiltro(filtros) ? (
          <button type="button" onClick={() => mudaFiltros(FILTROS_VAZIOS)} className="min-h-8 rounded px-2 font-semibold text-emerald-800 underline-offset-2 active:bg-neutral-100">
            Limpar filtros
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[700px] border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="bg-neutral-100">
              <th scope="col" className={cn(CELULA, "w-10 bg-neutral-200 text-center text-xs font-semibold text-neutral-600")}>#</th>
              {colunas.map((c) => (
                <CabecalhoColuna
                  key={c.chave}
                  coluna={c}
                  linhas={linhas}
                  filtros={filtros}
                  ordem={ordem?.chave === c.chave ? ordem.dir : null}
                  aberto={aberto === c.chave}
                  onAbrir={() => setAberto((a) => (a === c.chave ? null : c.chave))}
                  onFechar={fechar}
                  onOrdenarTitulo={() => alternaOrdem(c)}
                  onOrdenar={(dir) => ordenaPor(c.chave, dir)}
                  onValores={(v) => mudaValores(c.chave, v)}
                  onFaixa={(f) => mudaFaixa(c.chave, f)}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => (
              <tr
                key={chaveLinha(l)}
                className={cn(i % 2 === 1 ? "bg-neutral-50" : "bg-white", aoTocarLinha && "cursor-pointer active:bg-emerald-50")}
                onClick={aoTocarLinha ? (e) => {
                  // Links/botões da célula cuidam do próprio clique; selecionar texto não é tocar na linha.
                  if (e.target instanceof Element && e.target.closest("a, button")) return;
                  if (window.getSelection()?.toString()) return;
                  aoTocarLinha(l);
                } : undefined}
              >
                <td className={cn(CELULA, "bg-neutral-100 text-center text-xs text-neutral-500")}>{i + 1}</td>
                {colunas.map((c) => {
                  const direita = (c.alinhamento ?? (ehNumerica(c.tipo) ? "direita" : "esquerda")) === "direita";
                  return (
                    <td key={c.chave} className={cn(CELULA, "whitespace-nowrap", direita && "text-right tabular-nums", ordem?.chave === c.chave && "bg-emerald-50", c.classe?.(l))}>
                      {c.render ? c.render(l) : formatarCelula(c, l)}
                    </td>
                  );
                })}
              </tr>
            ))}
            {visiveis.length === 0 ? (
              <tr><td colSpan={colunas.length + 1} className="px-3 py-10 text-center text-neutral-500">{vazio}</td></tr>
            ) : null}
          </tbody>
          {temTotais ? (
            <tfoot className="sticky bottom-0 z-10">
              <tr className="bg-neutral-200 font-bold">
                <td className={cn(CELULA, "bg-neutral-300 text-center text-xs")}>Σ</td>
                {colunas.map((c, i) => {
                  const direita = (c.alinhamento ?? (ehNumerica(c.tipo) ? "direita" : "esquerda")) === "direita";
                  const conteudo = c.total ? c.total(visiveis) : i === 0 ? `Total · ${visiveis.length} ${rotuloItens(visiveis.length)}` : null;
                  return <td key={c.chave} className={cn(CELULA, "whitespace-nowrap", direita && "text-right tabular-nums")}>{conteudo}</td>;
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <p className="shrink-0 border-t border-neutral-200 px-3 py-1.5 text-xs text-neutral-500">
        Toque no título para ordenar e em ▾ para filtrar a coluna.{rodape ? <> {rodape}</> : null}
      </p>
    </div>
  );
}

interface PropsCabecalho<T> {
  coluna: Coluna<T>;
  linhas: readonly T[];
  filtros: Filtros;
  ordem: Direcao | null;
  aberto: boolean;
  onAbrir: () => void;
  onFechar: () => void;
  onOrdenarTitulo: () => void;
  onOrdenar: (dir: Direcao) => void;
  onValores: (v: readonly string[] | undefined) => void;
  onFaixa: (f: Faixa | undefined) => void;
}

function CabecalhoColuna<T>({ coluna: c, linhas, filtros, ordem, aberto, onAbrir, onFechar, onOrdenarTitulo, onOrdenar, onValores, onFaixa }: PropsCabecalho<T>) {
  const botao = useRef<HTMLButtonElement>(null);
  const filtrada = colunaFiltrada(filtros, c);
  const numerica = ehNumerica(c.tipo);
  // A lista só é montada com o menu aberto (pode ter centenas de produtos).
  const opcoes = useMemo(() => (aberto && !numerica ? valoresDaColuna(linhas, c) : []), [aberto, numerica, linhas, c]);
  const unidade = c.tipo === "moeda" ? " (R$)" : c.tipo === "percentual" ? " (%)" : "";

  return (
    <th
      scope="col"
      aria-sort={ordem ? (ordem === "asc" ? "ascending" : "descending") : "none"}
      className={cn(CELULA, "bg-neutral-100 p-0", ordem && "bg-emerald-100", filtrada && "bg-amber-100")}
    >
      <div className={cn("flex items-center", numerica ? "flex-row-reverse" : "flex-row")}>
        <button type="button" onClick={onOrdenarTitulo} className={cn("flex min-h-10 min-w-0 flex-1 items-center gap-1 whitespace-nowrap px-2 text-xs font-bold uppercase tracking-wide text-neutral-700", numerica ? "justify-end" : "justify-start")}>
          {c.rotulo}
          <span aria-hidden className={cn("text-[10px]", ordem ? "text-emerald-800" : "text-neutral-300")}>{ordem ? (ordem === "asc" ? "▲" : "▼") : "↕"}</span>
        </button>
        <button
          ref={botao}
          type="button"
          onClick={onAbrir}
          aria-label={`Filtrar ${c.rotulo}${filtrada ? " (filtro ativo)" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={aberto}
          className={cn("flex min-h-10 min-w-10 shrink-0 items-center justify-center text-xs active:bg-neutral-200", filtrada ? "font-bold text-amber-800" : "text-neutral-500")}
        >
          <span aria-hidden>{filtrada ? "⧩" : "▾"}</span>
        </button>
      </div>
      {aberto ? (
        c.tipo === "texto" ? (
          <MenuFiltroColuna tipo="valores" rotulo={c.rotulo} ancora={botao} ordemAtual={ordem} onOrdenar={onOrdenar} onFechar={onFechar} opcoes={opcoes} selecionados={filtros.valores[c.chave]} sufixo={c.sufixo ?? ""} onMudar={onValores} />
        ) : (
          <MenuFiltroColuna tipo="faixa" rotulo={c.rotulo} ancora={botao} ordemAtual={ordem} onOrdenar={onOrdenar} onFechar={onFechar} faixa={filtros.faixas[c.chave]} unidade={unidade} onMudar={onFaixa} />
        )
      ) : null}
    </th>
  );
}
