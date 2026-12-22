"use client";

import { useMemo, useState } from "react";
import type { MargemProduto } from "@borracharia/shared";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";
import {
  COLUNA_DA_METRICA, FILTROS_VAZIOS, GRUPO_PNEUS, filtrar, montarLinhas, opcoesMedida, ordenar, totalizar,
  type ColunaOrdem, type Direcao, type Filtros, type Metrica,
} from "@/lib/tabela-analise";

interface Coluna {
  chave: ColunaOrdem;
  rotulo: string;
  numerica: boolean;
}

const COLUNAS: readonly Coluna[] = [
  { chave: "nome", rotulo: "Produto", numerica: false },
  { chave: "categoria", rotulo: "Categoria", numerica: false },
  { chave: "medida", rotulo: "Medida", numerica: false },
  { chave: "unidades", rotulo: "Vendas (un)", numerica: true },
  { chave: "receita", rotulo: "Faturamento", numerica: true },
  { chave: "lucro", rotulo: "Lucro", numerica: true },
  { chave: "margem", rotulo: "Margem", numerica: true },
];

const CAMPO_FILTRO = "h-8 w-full rounded border border-neutral-300 bg-white px-2 text-xs font-normal text-neutral-900 placeholder:text-neutral-400 focus:border-marca focus:outline-none";
const CELULA = "border border-neutral-200 px-2 py-1.5";

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={ativo}
      className={cn(
        "min-h-9 shrink-0 rounded-full border px-3 text-sm font-semibold transition",
        ativo ? "border-marca bg-marca text-white" : "border-neutral-300 bg-white text-neutral-700 active:bg-neutral-100",
      )}
    >
      {children}
    </button>
  );
}

function SelectTamanho({ rotulo, valor, opcoes, sufixo, onChange }: { rotulo: string; valor: string; opcoes: string[]; sufixo?: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-sm font-medium text-neutral-700">
      {rotulo}
      <select
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-9 rounded-lg border border-neutral-300 bg-white px-2 text-sm text-neutral-900 focus:border-marca focus:outline-none"
      >
        <option value="">Todos</option>
        {opcoes.map((o) => <option key={o} value={o}>{o}{sufixo ?? ""}</option>)}
      </select>
    </label>
  );
}

/**
 * Tabela no estilo planilha: cabeçalho e filtros fixos, números de linha, bordas de grade, ordenação
 * por coluna, filtros por coluna e uma linha de totais do que está visível. Tudo é feito no navegador
 * a partir da margem por produto que a tela de Análises já carregou.
 */
export function TabelaAnalise({ produtos, metrica }: { produtos: readonly MargemProduto[]; metrica: Metrica }) {
  const linhas = useMemo(() => montarLinhas(produtos), [produtos]);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [ordem, setOrdem] = useState<{ col: ColunaOrdem; dir: Direcao }>({ col: COLUNA_DA_METRICA[metrica], dir: "desc" });

  const categorias = useMemo(() => [...new Set(linhas.map((l) => l.categoria))], [linhas]);
  const temPneus = linhas.some((l) => l.ehPneu);
  const mostraTamanho = temPneus && (filtros.categoria === "" || filtros.categoria === GRUPO_PNEUS || filtros.categoria === "Pneu" || filtros.categoria === "Pneu remold");

  // As opções de tamanho vêm só dos pneus da categoria escolhida, para não oferecer medida que não existe ali.
  const base = useMemo(() => filtrar(linhas, { ...FILTROS_VAZIOS, categoria: filtros.categoria }), [linhas, filtros.categoria]);
  const aros = useMemo(() => opcoesMedida(base, "aro"), [base]);
  const larguras = useMemo(() => opcoesMedida(base, "largura"), [base]);
  const perfis = useMemo(() => opcoesMedida(base, "perfil"), [base]);

  const visiveis = useMemo(() => ordenar(filtrar(linhas, filtros), ordem.col, ordem.dir), [linhas, filtros, ordem]);
  const totais = useMemo(() => totalizar(visiveis), [visiveis]);
  const filtrando = JSON.stringify(filtros) !== JSON.stringify(FILTROS_VAZIOS);

  const muda = (parcial: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parcial }));
  const escolheCategoria = (categoria: string) => muda({ categoria, aro: "", largura: "", perfil: "" });
  const ordenaPor = (col: ColunaOrdem) =>
    setOrdem((o) => (o.col === col ? { col, dir: o.dir === "desc" ? "asc" : "desc" } : { col, dir: col === "nome" || col === "categoria" ? "asc" : "desc" }));

  const colunaAtiva = (chave: ColunaOrdem) => chave === ordem.col;

  return (
    <div className="flex h-full flex-col">
      {/* Barra de filtros rápidos */}
      <div className="shrink-0 space-y-2 border-b border-neutral-200 bg-neutral-50 px-3 py-2">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Categoria">
          <Chip ativo={filtros.categoria === ""} onClick={() => escolheCategoria("")}>Tudo</Chip>
          {temPneus ? <Chip ativo={filtros.categoria === GRUPO_PNEUS} onClick={() => escolheCategoria(GRUPO_PNEUS)}>Pneus</Chip> : null}
          {categorias.map((c) => <Chip key={c} ativo={filtros.categoria === c} onClick={() => escolheCategoria(c)}>{c}</Chip>)}
        </div>
        {mostraTamanho ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm font-bold text-neutral-800">Tamanho</span>
            <SelectTamanho rotulo="Aro" valor={filtros.aro} opcoes={aros} sufixo={'"'} onChange={(aro) => muda({ aro })} />
            <SelectTamanho rotulo="Largura" valor={filtros.largura} opcoes={larguras} sufixo=" mm" onChange={(largura) => muda({ largura })} />
            <SelectTamanho rotulo="Perfil" valor={filtros.perfil} opcoes={perfis} sufixo="%" onChange={(perfil) => muda({ perfil })} />
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <input
            type="search"
            aria-label="Buscar produto"
            placeholder="Buscar produto, categoria ou medida…"
            value={filtros.texto}
            onChange={(e) => muda({ texto: e.target.value })}
            className="min-h-10 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm focus:border-marca focus:outline-none"
          />
          {filtrando ? (
            <button onClick={() => setFiltros(FILTROS_VAZIOS)} className="min-h-10 shrink-0 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-700 active:bg-neutral-100">
              Limpar filtros
            </button>
          ) : null}
        </div>
      </div>

      {/* Grade */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="bg-neutral-100">
              <th className={cn(CELULA, "w-10 bg-neutral-200 text-center text-xs font-semibold text-neutral-500")} scope="col">#</th>
              {COLUNAS.map((c) => (
                <th key={c.chave} scope="col" aria-sort={colunaAtiva(c.chave) ? (ordem.dir === "asc" ? "ascending" : "descending") : "none"} className={cn(CELULA, "bg-neutral-100 p-0", colunaAtiva(c.chave) && "bg-emerald-100")}>
                  <button onClick={() => ordenaPor(c.chave)} className={cn("flex min-h-10 w-full items-center gap-1 whitespace-nowrap px-2 text-xs font-bold uppercase tracking-wide text-neutral-700", c.numerica ? "justify-end" : "justify-start")}>
                    {c.rotulo}
                    <span aria-hidden className={cn("text-[10px]", colunaAtiva(c.chave) ? "text-emerald-800" : "text-neutral-300")}>
                      {colunaAtiva(c.chave) ? (ordem.dir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
            {/* Linha de filtros por coluna (como o AutoFiltro do Excel) */}
            <tr className="bg-white">
              <th className={cn(CELULA, "bg-neutral-200")} />
              <th className={cn(CELULA, "bg-white p-1")}>
                <input aria-label="Filtrar produto" placeholder="contém…" value={filtros.texto} onChange={(e) => muda({ texto: e.target.value })} className={CAMPO_FILTRO} />
              </th>
              <th className={cn(CELULA, "bg-white p-1")}>
                <select aria-label="Filtrar categoria" value={filtros.categoria} onChange={(e) => escolheCategoria(e.target.value)} className={CAMPO_FILTRO}>
                  <option value="">Todas</option>
                  {temPneus ? <option value={GRUPO_PNEUS}>Pneus (todos)</option> : null}
                  {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </th>
              <th className={cn(CELULA, "bg-white p-1")} />
              <th className={cn(CELULA, "bg-white p-1")}>
                <input aria-label="Vendas mínimas" inputMode="numeric" placeholder="mín." value={filtros.minUnidades} onChange={(e) => muda({ minUnidades: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />
              </th>
              <th className={cn(CELULA, "bg-white p-1")}>
                <input aria-label="Faturamento mínimo" inputMode="decimal" placeholder="mín." value={filtros.minReceita} onChange={(e) => muda({ minReceita: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />
              </th>
              <th className={cn(CELULA, "bg-white p-1")}>
                <input aria-label="Lucro mínimo" inputMode="decimal" placeholder="mín." value={filtros.minLucro} onChange={(e) => muda({ minLucro: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />
              </th>
              <th className={cn(CELULA, "bg-white p-1")}>
                <input aria-label="Margem mínima em porcentagem" inputMode="decimal" placeholder="mín. %" value={filtros.minMargem} onChange={(e) => muda({ minMargem: e.target.value })} className={cn(CAMPO_FILTRO, "text-right")} />
              </th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => (
              <tr key={l.produtoId} className={i % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                <td className={cn(CELULA, "bg-neutral-100 text-center text-xs text-neutral-500")}>{i + 1}</td>
                <td className={cn(CELULA, "font-medium", colunaAtiva("nome") && "bg-emerald-50")}>
                  {l.nome}{l.semCusto ? <span title="Tem venda sem custo cadastrado" className="ml-1 text-amber-600">⚠</span> : null}
                </td>
                <td className={cn(CELULA, "whitespace-nowrap", colunaAtiva("categoria") && "bg-emerald-50")}>{l.categoria}</td>
                <td className={cn(CELULA, "whitespace-nowrap", colunaAtiva("medida") && "bg-emerald-50")}>{l.medidaTexto || <span className="text-neutral-300">—</span>}</td>
                <td className={cn(CELULA, "text-right tabular-nums", colunaAtiva("unidades") && "bg-emerald-50")}>{l.unidades}</td>
                <td className={cn(CELULA, "whitespace-nowrap text-right tabular-nums", colunaAtiva("receita") && "bg-emerald-50")}>{formatarMoeda(l.receita)}</td>
                <td className={cn(CELULA, "whitespace-nowrap text-right font-semibold tabular-nums", l.lucro < 0 ? "text-red-700" : "text-emerald-700", colunaAtiva("lucro") && "bg-emerald-50")}>{formatarMoeda(l.lucro)}</td>
                <td className={cn(CELULA, "text-right tabular-nums", colunaAtiva("margem") && "bg-emerald-50")}>{formatarPercentual(l.margem)}</td>
              </tr>
            ))}
            {visiveis.length === 0 ? (
              <tr><td colSpan={COLUNAS.length + 1} className="px-3 py-10 text-center text-neutral-500">Nenhum produto com esses filtros.</td></tr>
            ) : null}
          </tbody>
          <tfoot className="sticky bottom-0 z-10">
            <tr className="bg-neutral-200 font-bold">
              <td className={cn(CELULA, "bg-neutral-300 text-center text-xs")}>Σ</td>
              <td className={CELULA} colSpan={3}>Total · {totais.linhas} {totais.linhas === 1 ? "produto" : "produtos"}</td>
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
