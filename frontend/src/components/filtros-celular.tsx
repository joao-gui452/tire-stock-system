"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, ChevronDown, ListFilter } from "lucide-react";
import { CorpoFaixa, CorpoValores } from "@/components/filtro-coluna";
import type { Coluna } from "@/components/tabela-planilha";
import { Botao, Folha, ListaOpcoes } from "@/components/ui";
import { colunaFiltrada, descreverFiltro, ehNumerica, unidadeDaFaixa, valoresDaColuna, type Direcao, type Faixa, type Filtros } from "@/lib/tabela-planilha";
import { cn } from "@/lib/utils";

interface Ordem { chave: string; dir: Direcao }
interface Props<T> {
  linhas: readonly T[];
  colunas: readonly Coluna<T>[];
  filtros: Filtros;
  ordem: Ordem | null;
  contagem: string;
  /** Quantos itens passam pelos filtros. */
  visiveis: number;
  onOrdenar: (o: Ordem | null) => void;
  onValores: (chave: string, v: readonly string[] | undefined) => void;
  onFaixa: (chave: string, f: Faixa | undefined) => void;
  onLimpar: () => void;
}

const BOTAO = "relative flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-neutral-700 active:bg-neutral-100";
const sentidos = (numerica: boolean): Array<[Direcao, string]> => (numerica ? [["desc", "maior primeiro"], ["asc", "menor primeiro"]] : [["asc", "A a Z"], ["desc", "Z a A"]]);

/** Ordenar e filtrar quando a tabela vira cartões: as mesmas colunas e regras do cabeçalho, agora numa folha. */
export function FiltrosCelular<T>({ linhas, colunas, filtros, ordem, contagem, visiveis, onOrdenar, onValores, onFaixa, onLimpar }: Props<T>) {
  const [folha, setFolha] = useState(false);
  const [ordenando, setOrdenando] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const ativos = colunas.filter((c) => colunaFiltrada(filtros, c)).length;
  const colunaOrdem = colunas.find((c) => c.chave === ordem?.chave);
  const opcoesOrdem = [
    { valor: "", rotulo: "Ordem padrão" },
    ...colunas.flatMap((c) => sentidos(ehNumerica(c.tipo) || c.alinhamento === "direita").map(([dir, texto]) => ({ valor: `${dir}:${c.chave}`, rotulo: `${c.rotulo}: ${texto}` }))),
  ];

  function ordenarPor(valor: string) {
    const [dir, ...chave] = valor.split(":");
    onOrdenar(dir === "asc" || dir === "desc" ? { dir, chave: chave.join(":") } : null);
    setOrdenando(false);
  }

  return (
    <div className="flex items-center justify-between gap-1 border-b border-neutral-200 pl-4 pr-2">
      <p className="min-w-0 truncate text-sm text-neutral-500">{contagem}</p>
      <div className="flex shrink-0">
        <button type="button" aria-haspopup="dialog" aria-label={`Ordenar por: ${colunaOrdem?.rotulo ?? "ordem padrão"}`} onClick={() => setOrdenando(true)} className={cn(BOTAO, ordem && "text-marca-escuro")}>
          <ArrowUpDown aria-hidden className="size-4" /> {colunaOrdem?.rotulo ?? "Ordenar"}
        </button>
        <button type="button" onClick={() => setFolha(true)} className={cn(BOTAO, ativos > 0 && "text-marca-escuro")}>
          <ListFilter aria-hidden className="size-4" /> Filtrar{ativos > 0 ? ` (${ativos})` : ""}
        </button>
      </div>

      <Folha aberta={ordenando} titulo="Ordenar por" onFechar={() => setOrdenando(false)}>
        <div className="-mx-2"><ListaOpcoes toque titulo="Ordenar por" opcoes={opcoesOrdem} valor={ordem ? `${ordem.dir}:${ordem.chave}` : ""} onEscolher={ordenarPor} /></div>
      </Folha>

      <Folha aberta={folha} titulo="Filtrar" onFechar={() => setFolha(false)}>
        <ul className="divide-y divide-neutral-200">
          {colunas.map((c) => (
            <li key={c.chave}>
              <button type="button" aria-expanded={aberta === c.chave} onClick={() => setAberta((a) => (a === c.chave ? null : c.chave))} className="flex min-h-12 w-full items-center gap-2 text-left">
                <span className={cn("min-w-0 flex-1 truncate", colunaFiltrada(filtros, c) && "font-semibold text-marca-escuro")}>{colunaFiltrada(filtros, c) ? descreverFiltro(filtros, c) : c.rotulo}</span>
                <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-neutral-500 transition-transform duration-rapida ease-suave motion-reduce:transition-none", aberta === c.chave && "rotate-180")} />
              </button>
              {aberta === c.chave ? (
                <div className="surgir mb-3 flex max-h-80 flex-col rounded-xl bg-neutral-50">
                  {c.tipo === "texto"
                    ? <Valores coluna={c} linhas={linhas} selecionados={filtros.valores[c.chave]} onMudar={(v) => onValores(c.chave, v)} />
                    : <CorpoFaixa rotulo={c.rotulo} faixa={filtros.faixas[c.chave]} unidade={unidadeDaFaixa(c.tipo)} onMudar={(f) => onFaixa(c.chave, f)} />}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="pb-seguro sticky bottom-[calc(-0.5rem-env(safe-area-inset-bottom))] flex gap-2 bg-white pt-3">
          <Botao variante="secundario" className="flex-1" disabled={ativos === 0} onClick={onLimpar}>Limpar</Botao>
          <Botao className="flex-1" onClick={() => setFolha(false)}>Ver {visiveis}</Botao>
        </div>
      </Folha>
    </div>
  );
}

function Valores<T>({ coluna, linhas, selecionados, onMudar }: { coluna: Coluna<T>; linhas: readonly T[]; selecionados: readonly string[] | undefined; onMudar: (v: readonly string[] | undefined) => void }) {
  const opcoes = useMemo(() => valoresDaColuna(linhas, coluna), [linhas, coluna]);
  return <CorpoValores rotulo={coluna.rotulo} opcoes={opcoes} selecionados={selecionados} sufixo={coluna.sufixo ?? ""} onMudar={onMudar} />;
}
