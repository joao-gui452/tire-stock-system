"use client";

import { useMemo, useState } from "react";
import type { MargemProduto } from "@borracharia/shared";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";
import {
  COLUNA_DA_METRICA, FILTROS_VAZIOS, filtrar, montarLinhas, opcoesAtributo, ordenar, temFiltro, tipoPorId, totaisPorTipo, totalizar,
  type ColunaOrdem, type Direcao, type Filtros, type Metrica, type Tipo, type TipoId, type Totais,
} from "@/lib/tabela-analise";

interface Coluna {
  chave: ColunaOrdem;
  rotulo: string;
  numerica: boolean;
}

/** Colunas do tipo: Produto, (Categoria só no resumo), atributos do tipo e os números. */
function colunasDoTipo(tipo: Tipo): Coluna[] {
  return [
    { chave: "nome", rotulo: "Produto", numerica: false },
    ...(tipo.id === "resumo" ? [{ chave: "categoria", rotulo: "Categoria", numerica: false }] : []),
    ...tipo.atributos.filter((a) => a.coluna).map((a) => ({ chave: `attr:${a.chave}`, rotulo: a.rotulo, numerica: false })),
    { chave: "unidades", rotulo: "Vendas (un)", numerica: true },
    { chave: "receita", rotulo: "Faturamento", numerica: true },
    { chave: "lucro", rotulo: "Lucro", numerica: true },
    { chave: "margem", rotulo: "Margem", numerica: true },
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

const CAMPO_FILTRO = "h-8 w-full rounded border border-neutral-300 bg-white px-2 text-xs font-normal text-neutral-900 placeholder:text-neutral-400 focus:border-marca focus:outline-none";
const CELULA = "border border-neutral-200 px-2 py-1.5";

function SelectAtributo({ rotulo, valor, opcoes, sufixo, onChange }: { rotulo: string; valor: string; opcoes: string[]; sufixo: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-sm font-medium text-neutral-700">
      {rotulo}
      <select
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-9 rounded-lg border border-neutral-300 bg-white px-2 text-sm text-neutral-900 focus:border-marca focus:outline-none"
      >
        <option value="">Todos</option>
        {opcoes.map((o) => <option key={o} value={o}>{o}{sufixo}</option>)}
      </select>
    </label>
  );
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
                "flex min-w-[7.5rem] shrink-0 flex-col items-start rounded-xl border p-2 text-left transition active:scale-[0.97]",
                ativo ? "border-marca bg-marca text-white shadow" : "border-neutral-300 bg-white text-neutral-800 active:bg-neutral-100",
              )}
            >
              <span className="text-sm font-bold">{tipo.icone} {tipo.rotulo}</span>
              <span className={cn("text-base font-extrabold", ativo ? "text-white" : "text-neutral-900")}>{valorDaMetrica(totais, metrica)}</span>
              <span className={cn("text-xs", ativo ? "text-white/80" : "text-neutral-500")}>{totais.linhas} produtos · {totais.unidades} un</span>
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

/** Tabela no estilo planilha de um tipo: cabeçalho e filtros fixos, nº de linha, grade, ordenação, totais. */
function TabelaDoTipo({ produtos, tipo, metrica }: { produtos: readonly MargemProduto[]; tipo: Tipo; metrica: Metrica }) {
  const linhas = useMemo(() => montarLinhas(produtos, tipo), [produtos, tipo]);
  const colunas = useMemo(() => colunasDoTipo(tipo), [tipo]);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [ordem, setOrdem] = useState<{ col: ColunaOrdem; dir: Direcao }>({ col: COLUNA_DA_METRICA[metrica], dir: "desc" });

  const categorias = useMemo(() => [...new Set(linhas.map((l) => l.categoria))], [linhas]);
  const filtrosAtributo = tipo.atributos.filter((a) => a.filtro);
  const visiveis = useMemo(() => ordenar(filtrar(linhas, filtros), ordem.col, ordem.dir, tipo), [linhas, filtros, ordem, tipo]);
  const totais = useMemo(() => totalizar(visiveis), [visiveis]);

  const muda = (parcial: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parcial }));
  const mudaAtributo = (chave: string, valor: string) => setFiltros((f) => ({ ...f, atributos: { ...f.atributos, [chave]: valor } }));
  const ordenaPor = (col: ColunaOrdem) =>
    setOrdem((o) => (o.col === col ? { col, dir: o.dir === "desc" ? "asc" : "desc" } : { col, dir: col === "nome" || col === "categoria" || col.startsWith("attr:") ? "asc" : "desc" }));
  const ativa = (chave: ColunaOrdem) => chave === ordem.col;
  const sufixoDe = (chave: string) => tipo.atributos.find((a) => `attr:${a.chave}` === chave)?.sufixo ?? "";

  /** Célula de filtro de cada coluna (a linha de baixo do cabeçalho, como o AutoFiltro do Excel). */
  const filtroDaColuna = (c: Coluna) => {
    switch (c.chave) {
      case "nome":
        return <input aria-label="Filtrar produto" placeholder="contém…" value={filtros.texto} onChange={(e) => muda({ texto: e.target.value })} className={CAMPO_FILTRO} />;
      case "categoria":
        return (
          <select aria-label="Filtrar categoria" value={filtros.categoria} onChange={(e) => muda({ categoria: e.target.value })} className={CAMPO_FILTRO}>
            <option value="">Todas</option>
            {categorias.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
        );
      case "unidades": return <input aria-label="Vendas mínimas" inputMode="numeric" placeholder="mín." value={filtros.minUnidades} onChange={(e) => muda({ minUnidades: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />;
      case "receita": return <input aria-label="Faturamento mínimo" inputMode="decimal" placeholder="mín." value={filtros.minReceita} onChange={(e) => muda({ minReceita: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />;
      case "lucro": return <input aria-label="Lucro mínimo" inputMode="decimal" placeholder="mín." value={filtros.minLucro} onChange={(e) => muda({ minLucro: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />;
      case "margem": return <input aria-label="Margem mínima em porcentagem" inputMode="decimal" placeholder="mín. %" value={filtros.minMargem} onChange={(e) => muda({ minMargem: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />;
      default: return null;
    }
  };

  const celula = (l: (typeof visiveis)[number], c: Coluna) => {
    const base = cn(CELULA, ativa(c.chave) && "bg-emerald-50");
    switch (c.chave) {
      case "nome": return <td key={c.chave} className={cn(base, "font-medium")}>{l.nome}{l.semCusto ? <span title="Tem venda sem custo cadastrado" className="ml-1 text-amber-600">⚠</span> : null}</td>;
      case "categoria": return <td key={c.chave} className={cn(base, "whitespace-nowrap")}>{l.categoria}</td>;
      case "unidades": return <td key={c.chave} className={cn(base, "text-right tabular-nums")}>{l.unidades}</td>;
      case "receita": return <td key={c.chave} className={cn(base, "whitespace-nowrap text-right tabular-nums")}>{formatarMoeda(l.receita)}</td>;
      case "lucro": return <td key={c.chave} className={cn(base, "whitespace-nowrap text-right font-semibold tabular-nums", l.lucro < 0 ? "text-red-700" : "text-emerald-700")}>{formatarMoeda(l.lucro)}</td>;
      case "margem": return <td key={c.chave} className={cn(base, "text-right tabular-nums")}>{formatarPercentual(l.margem)}</td>;
      default: {
        const v = l.atributos[c.chave.slice(5)] ?? null;
        return <td key={c.chave} className={cn(base, "whitespace-nowrap")}>{v ? `${v}${sufixoDe(c.chave)}` : <span className="text-neutral-300">—</span>}</td>;
      }
    }
  };

  // Colunas à esquerda dos números: o total fica numa célula só, que ocupa o espaço delas.
  const colunasTexto = colunas.filter((c) => !c.numerica).length;

  return (
    <div className="flex h-full flex-col">
      {/* Filtros do tipo: tamanho do pneu, amperagem da bateria, viscosidade do óleo… */}
      <div className="shrink-0 space-y-2 border-b border-neutral-200 bg-white px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {filtrosAtributo.length > 0 ? <span className="text-sm font-bold text-neutral-800">Filtrar</span> : null}
          {filtrosAtributo.map((a) => (
            <SelectAtributo key={a.chave} rotulo={a.rotulo} valor={filtros.atributos[a.chave] ?? ""} opcoes={opcoesAtributo(linhas, a.chave)} sufixo={a.sufixo ?? ""} onChange={(v) => mudaAtributo(a.chave, v)} />
          ))}
          <input
            type="search"
            aria-label="Buscar produto"
            placeholder="Buscar…"
            value={filtros.texto}
            onChange={(e) => muda({ texto: e.target.value })}
            className="min-h-9 min-w-[8rem] flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm focus:border-marca focus:outline-none"
          />
          {temFiltro(filtros) ? (
            <button onClick={() => setFiltros(FILTROS_VAZIOS)} className="min-h-9 shrink-0 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-700 active:bg-neutral-100">
              Limpar filtros
            </button>
          ) : null}
        </div>
      </div>

      {/* Grade */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[700px] border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="bg-neutral-100">
              <th className={cn(CELULA, "w-10 bg-neutral-200 text-center text-xs font-semibold text-neutral-500")} scope="col">#</th>
              {colunas.map((c) => (
                <th key={c.chave} scope="col" aria-sort={ativa(c.chave) ? (ordem.dir === "asc" ? "ascending" : "descending") : "none"} className={cn(CELULA, "bg-neutral-100 p-0", ativa(c.chave) && "bg-emerald-100")}>
                  <button onClick={() => ordenaPor(c.chave)} className={cn("flex min-h-10 w-full items-center gap-1 whitespace-nowrap px-2 text-xs font-bold uppercase tracking-wide text-neutral-700", c.numerica ? "justify-end" : "justify-start")}>
                    {c.rotulo}
                    <span aria-hidden className={cn("text-[10px]", ativa(c.chave) ? "text-emerald-800" : "text-neutral-300")}>
                      {ativa(c.chave) ? (ordem.dir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
            <tr className="bg-white">
              <th className={cn(CELULA, "bg-neutral-200")} />
              {colunas.map((c) => <th key={c.chave} className={cn(CELULA, "bg-white p-1")}>{filtroDaColuna(c)}</th>)}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => (
              <tr key={l.produtoId} className={i % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                <td className={cn(CELULA, "bg-neutral-100 text-center text-xs text-neutral-500")}>{i + 1}</td>
                {colunas.map((c) => celula(l, c))}
              </tr>
            ))}
            {visiveis.length === 0 ? (
              <tr><td colSpan={colunas.length + 1} className="px-3 py-10 text-center text-neutral-500">Nenhum produto com esses filtros.</td></tr>
            ) : null}
          </tbody>
          <tfoot className="sticky bottom-0 z-10">
            <tr className="bg-neutral-200 font-bold">
              <td className={cn(CELULA, "bg-neutral-300 text-center text-xs")}>Σ</td>
              <td className={CELULA} colSpan={colunasTexto}>Total · {totais.linhas} {totais.linhas === 1 ? "produto" : "produtos"}</td>
              <td className={cn(CELULA, "text-right tabular-nums")}>{totais.unidades}</td>
              <td className={cn(CELULA, "whitespace-nowrap text-right tabular-nums")}>{formatarMoeda(totais.receita)}</td>
              <td className={cn(CELULA, "whitespace-nowrap text-right tabular-nums text-emerald-800")}>{formatarMoeda(totais.lucro)}</td>
              <td className={cn(CELULA, "text-right tabular-nums")}>{formatarPercentual(totais.margem)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="shrink-0 border-t border-neutral-200 px-3 py-1.5 text-xs text-neutral-500">
        Toque no título da coluna para ordenar. ⚠ = tem venda sem custo cadastrado (fora da margem).
      </p>
    </div>
  );
}
