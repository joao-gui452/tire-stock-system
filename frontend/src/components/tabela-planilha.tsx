"use client";

import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, ListFilter, X } from "lucide-react";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";
import {
  FILTROS_VAZIOS, colunaFiltrada, comUnidade, descreverFiltro, ehNumerica, filtrar, limparColuna, ordenar, proximaCelula, temFiltro, unidadeDaFaixa, valoresDaColuna,
  type ColunaDados, type Direcao, type EntradaCelula, type Faixa, type Filtros, type Passo, type PosicaoCelula,
} from "@/lib/tabela-planilha";
import { CelulaEditavel, type EdicaoCelula } from "@/components/celula-editavel";
import { MenuFiltroColuna } from "@/components/filtro-coluna";
import { FiltrosCelular } from "@/components/filtros-celular";
import { useTelaPequena } from "@/hooks/use-tela-pequena";

/** Coluna da tabela: os dados (`ColunaDados`) mais o jeito de mostrar a célula. */
export interface Coluna<T> extends ColunaDados<T> {
  /** Alinhamento; padrão: números à direita, texto à esquerda. */
  alinhamento?: "esquerda" | "direita";
  /** Célula personalizada; padrão: formata conforme `tipo` (moeda, percentual…). */
  render?: (linha: T) => ReactNode;
  /** Classes extras da célula (ex.: cor do lucro). */
  classe?: (linha: T) => string | undefined;
  /** Unidade mostrada junto do valor na lista de filtro (ex.: ' A', '"'). */
  sufixo?: string;
  /** Célula da linha de totais, calculada sobre as linhas visíveis. */
  total?: (visiveis: readonly T[]) => ReactNode;
  /** Texto longo (nome, motivo): a coluna fica larga e quebra em até duas linhas em vez de empurrar as outras. */
  longa?: boolean;
  /** Fica sempre à vista na borda direita (ex.: botões da linha), mesmo com rolagem lateral. */
  fixaNoFim?: boolean;
  /** Célula que se preenche na própria tabela; null = esta linha não é editável aqui. Exige `aoEditar` na tabela. */
  edicao?: (linha: T) => EdicaoCelula | null;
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
  vazio?: ReactNode;
  /** Nota fixa embaixo da tabela. */
  rodape?: ReactNode;
  /** Toque em qualquer ponto da linha. É um atalho: ofereça também um link/botão numa célula para o teclado. */
  aoTocarLinha?: (linha: T) => void;
  /** Faz a linha inteira receber o foco: as setas andam entre as linhas e as outras teclas chegam aqui. */
  aoTeclarLinha?: (linha: T, e: KeyboardEvent) => void;
  /** Guarda o que foi feito numa célula com `edicao` e devolve o erro (null = válido). */
  aoEditar?: (linha: T, chaveColuna: string, entrada: EntradaCelula) => string | null;
  /** No celular, cada linha vira este cartão, que cuida do próprio toque. Recebe a lista visível, na ordem da tela. */
  cartao?: (linha: T, visiveis: readonly T[]) => ReactNode;
}

const CELULA = "border-b border-neutral-200 px-3";
/** Primeira coluna presa na rolagem lateral; a linha divisória só aparece quando há algo escondido atrás dela. */
const PRESA = "sticky left-0 z-[1] group-data-[rolada=true]/tabela:shadow-[1px_0_0_rgb(var(--cor-neutral-200))]";
const FIXA_NO_FIM = "sticky right-0 z-[1]";
/** Foco da linha, desenhado em cada célula: um contorno na linha ficaria atrás das colunas presas. */
const FOCO_LINHA = "group-focus-visible/linha:shadow-[inset_0_2px_0_rgb(var(--cor-marca)),inset_0_-2px_0_rgb(var(--cor-marca))]";
const LONGA = "min-w-[9.5rem] max-w-[9.5rem] whitespace-normal leading-[1.15rem] sm:min-w-[15rem] sm:max-w-[26rem]";
const ITENS_PADRAO = { singular: "item", plural: "itens" };

const aDireita = <T,>(c: Coluna<T>): boolean => (c.alinhamento ?? (ehNumerica(c.tipo) ? "direita" : "esquerda")) === "direita";

function formatarCelula<T>(col: Coluna<T>, l: T): ReactNode {
  const v = col.valor(l);
  if (v === null || v === undefined || v === "") return <span className="text-neutral-500">—</span>;
  if (typeof v === "number") {
    if (col.tipo === "moeda") return formatarMoeda(v);
    if (col.tipo === "percentual") return formatarPercentual(v);
  }
  return comUnidade(v, col.sufixo);
}

interface Ativa extends PosicaoCelula { editando: boolean; /** Texto que substitui o atual ao abrir (tecla digitada ou colado). */ inicial?: string }

/** O que a linha pode pedir à tabela. A mesma referência a vida toda: linha que não mudou não é redesenhada. */
interface Acoes<T> {
  abrir: (linha: T, coluna: string, inicial?: string) => void;
  focar: (linha: T, coluna: string) => void;
  confirmar: (linha: T, coluna: string, entrada: EntradaCelula, passo: Passo | null) => void;
  cancelar: (linha: T, coluna: string, antes: EntradaCelula) => void;
  mover: (linha: T, coluna: string, passo: Passo) => void;
  tocar: (linha: T) => void;
  focarLinha: (linha: T) => void;
  teclarLinha: (linha: T, e: KeyboardEvent<HTMLTableRowElement>) => void;
}

/**
 * Tabela no estilo planilha: cabeçalho fixo com filtro em cada coluna, primeira coluna presa, ordenação,
 * linha de totais opcional e, com `aoEditar`, células que se preenchem ali mesmo. Genérica: serve a qualquer
 * painel. No celular, com `cartao`, vira uma lista com os mesmos filtros e a mesma ordenação.
 */
export function TabelaPlanilha<T>(props: TabelaPlanilhaProps<T>) {
  const { linhas, colunas, chaveLinha, ordemInicial, filtrosIniciais = FILTROS_VAZIOS, aoMudarFiltros, itens = ITENS_PADRAO, vazio = "Nada com esses filtros.", rodape, aoTocarLinha, aoTeclarLinha, aoEditar, cartao } = props;
  const [filtros, setFiltros] = useState<Filtros>(filtrosIniciais);
  const [ordem, setOrdem] = useState<{ chave: string; dir: Direcao } | null>(ordemInicial ?? null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [ativa, setAtiva] = useState<Ativa | null>(null);
  const [linhaFocada, setLinhaFocada] = useState<string | null>(null);
  const fechar = useCallback(() => setAberto(null), []);
  const rolagem = useRef<HTMLDivElement>(null);
  const emCartoes = useTelaPequena() && cartao !== undefined;

  const colunaOrdem = ordem ? colunas.find((c) => c.chave === ordem.chave) : undefined;
  const visiveis = useMemo(() => {
    const filtradas = filtrar(linhas, colunas, filtros);
    return ordem && colunaOrdem ? ordenar(filtradas, colunaOrdem, ordem.dir) : filtradas;
  }, [linhas, colunas, filtros, ordem, colunaOrdem]);

  const temTotais = colunas.some((c) => c.total);
  const rotuloItens = (n: number) => (n === 1 ? itens.singular : itens.plural);
  const alternaOrdem = (col: Coluna<T>) =>
    setOrdem((o) => (o?.chave === col.chave ? { chave: col.chave, dir: o.dir === "desc" ? "asc" : "desc" } : { chave: col.chave, dir: ehNumerica(col.tipo) ? "desc" : "asc" }));
  const mudaFiltros = (novos: Filtros) => {
    setFiltros(novos);
    aoMudarFiltros?.(novos);
  };
  const mudaValores = (chave: string, v: readonly string[] | undefined) => {
    const { [chave]: _antes, ...valores } = filtros.valores;
    mudaFiltros({ ...filtros, valores: v === undefined ? valores : { ...valores, [chave]: v } });
  };
  const mudaFaixa = (chave: string, faixa: Faixa | undefined) => {
    const { [chave]: _antes, ...faixas } = filtros.faixas;
    mudaFiltros({ ...filtros, faixas: faixa === undefined ? faixas : { ...faixas, [chave]: faixa } });
  };

  // ─── Edição ───
  const atual = useRef({ visiveis, colunas, chaveLinha, aoEditar, aoTocarLinha, aoTeclarLinha });
  atual.current = { visiveis, colunas, chaveLinha, aoEditar, aoTocarLinha, aoTeclarLinha };
  /** Só mexe no foco quando a mudança veio do teclado (ou do fim de uma edição), nunca ao redesenhar. */
  const levarFoco = useRef(false);

  const acoes = useMemo<Acoes<T>>(() => {
    const posicao = (l: T, coluna: string): PosicaoCelula => ({ linha: atual.current.chaveLinha(l), coluna });
    const ir = (de: PosicaoCelula, passo: Passo, editar: boolean): boolean => {
      const { visiveis: v, colunas: c, chaveLinha: chave } = atual.current;
      const destino = proximaCelula(v, chave, c.map((x) => ({ chave: x.chave, edicao: x.edicao })), de, passo);
      if (!destino) return false;
      levarFoco.current = true;
      setAtiva({ ...destino, editando: editar });
      return true;
    };
    const parar = (p: PosicaoCelula) => { levarFoco.current = true; setAtiva({ ...p, editando: false }); };
    return {
      abrir: (l, coluna, inicial) => { levarFoco.current = true; setAtiva({ ...posicao(l, coluna), editando: true, ...(inicial === undefined ? {} : { inicial }) }); },
      focar: (l, coluna) => { const p = posicao(l, coluna); setAtiva((a) => (a?.linha === p.linha && a.coluna === coluna ? a : { ...p, editando: false })); },
      confirmar: (l, coluna, entrada, passo) => {
        const erro = atual.current.aoEditar?.(l, coluna, entrada);
        const p = posicao(l, coluna);
        // Saiu clicando fora: a célula fecha, e o erro (se houver) continua marcado nela.
        if (passo === null) setAtiva((a) => (a?.linha === p.linha && a.coluna === coluna ? { ...p, editando: false } : a));
        else if (!erro && !ir(p, passo, true)) parar(p);
      },
      cancelar: (l, coluna, antes) => { atual.current.aoEditar?.(l, coluna, antes); parar(posicao(l, coluna)); },
      mover: (l, coluna, passo) => { ir(posicao(l, coluna), passo, false); },
      tocar: (l) => atual.current.aoTocarLinha?.(l),
      focarLinha: (l) => setLinhaFocada(atual.current.chaveLinha(l)),
      teclarLinha: (l, e) => {
        if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return; // tecla de um botão da linha
        const vizinha = e.key === "ArrowDown" ? e.currentTarget.nextElementSibling : e.key === "ArrowUp" ? e.currentTarget.previousElementSibling : undefined;
        if (vizinha === undefined) return atual.current.aoTeclarLinha?.(l, e);
        e.preventDefault();
        if (vizinha instanceof HTMLElement) vizinha.focus();
      },
    };
  }, []);

  useLayoutEffect(() => {
    if (!levarFoco.current || !ativa || !rolagem.current) return;
    levarFoco.current = false;
    const caixa = rolagem.current;
    const celula = caixa.querySelector<HTMLElement>("[data-ativa=true]");
    if (!celula) return;
    // Sem isto a célula pararia escondida atrás da coluna presa.
    const presa = caixa.querySelector<HTMLElement>("thead th")?.offsetWidth ?? 0;
    caixa.style.scrollPaddingLeft = `${presa + 8}px`;
    celula.scrollIntoView({ block: "nearest", inline: "nearest" });
    celula.focus({ preventScroll: true });
    if (celula instanceof HTMLInputElement && ativa.inicial === undefined) celula.select();
  }, [ativa]);

  // Uma parada só no Tab: a célula em uso, ou a primeira editável enquanto ninguém usou nenhuma.
  const ativaVisivel = ativa && visiveis.some((l) => chaveLinha(l) === ativa.linha) ? ativa : null;
  const parada = useMemo<PosicaoCelula | null>(() => {
    if (ativaVisivel || !aoEditar) return ativaVisivel;
    for (const l of visiveis) for (const c of colunas) if (c.edicao?.(l)) return { linha: chaveLinha(l), coluna: c.chave };
    return null;
  }, [ativaVisivel, aoEditar, visiveis, colunas, chaveLinha]);

  // Como nas células: uma linha só no Tab, a última em foco ou a primeira.
  const primeira = visiveis[0];
  const linhaNoTab = !aoTeclarLinha ? null
    : linhaFocada !== null && visiveis.some((l) => chaveLinha(l) === linhaFocada) ? linhaFocada
    : primeira !== undefined ? chaveLinha(primeira) : null;

  const filtradas = colunas.filter((c) => colunaFiltrada(filtros, c));

  if (emCartoes) {
    return (
      <div>
        <FiltrosCelular
          linhas={linhas} colunas={colunas} filtros={filtros} ordem={ordem}
          visiveis={visiveis.length}
          contagem={`${visiveis.length === linhas.length ? "" : `${visiveis.length} de `}${linhas.length} ${rotuloItens(linhas.length)}`}
          onOrdenar={setOrdem} onValores={mudaValores} onFaixa={mudaFaixa} onLimpar={() => mudaFiltros(FILTROS_VAZIOS)}
        />
        {visiveis.length === 0 ? <p className="px-3 py-10 text-center text-neutral-500">{vazio}</p> : (
          <ul className="divide-y divide-neutral-200">
            {visiveis.map((l) => <li key={chaveLinha(l)}>{cartao(l, visiveis)}</li>)}
          </ul>
        )}
        {rodape ? <p className="border-t border-neutral-200 px-4 py-3 text-xs text-neutral-500">{rodape}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {temFiltro(filtros) ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-200 px-3 py-1.5 text-sm">
          <span className="text-neutral-600">{visiveis.length} de {linhas.length} {rotuloItens(linhas.length)}</span>
          {filtradas.map((c) => (
            <button key={c.chave} type="button" onClick={() => mudaFiltros(limparColuna(filtros, c.chave))} aria-label={`Tirar o filtro ${descreverFiltro(filtros, c)}`}
              className="inline-flex min-h-8 max-w-72 items-center gap-1 rounded-lg bg-marca-claro px-2 text-marca-escuro hover:underline [@media(pointer:coarse)]:min-h-11">
              <span className="truncate">{descreverFiltro(filtros, c)}</span><X aria-hidden className="size-3.5 shrink-0" />
            </button>
          ))}
          <button type="button" onClick={() => mudaFiltros(FILTROS_VAZIOS)} className="min-h-8 rounded-lg px-2 font-medium text-neutral-700 hover:bg-neutral-100 [@media(pointer:coarse)]:min-h-11">
            Limpar filtros
          </button>
        </div>
      ) : null}

      <div ref={rolagem} data-guarda-rolagem onScroll={(e) => { e.currentTarget.dataset.rolada = String(e.currentTarget.scrollLeft > 0); }} className="group/tabela min-h-0 flex-1 scroll-pb-12 scroll-pt-14 overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10">
            <tr>
              {colunas.map((c, i) => (
                <CabecalhoColuna
                  key={c.chave}
                  coluna={c}
                  presa={i === 0}
                  linhas={linhas}
                  filtros={filtros}
                  ordem={ordem?.chave === c.chave ? ordem.dir : null}
                  aberto={aberto === c.chave}
                  onAbrir={() => setAberto((a) => (a === c.chave ? null : c.chave))}
                  onFechar={fechar}
                  onOrdenarTitulo={() => alternaOrdem(c)}
                  onOrdenar={(dir) => setOrdem({ chave: c.chave, dir })}
                  onValores={(v) => mudaValores(c.chave, v)}
                  onFaixa={(f) => mudaFaixa(c.chave, f)}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l) => {
              const chave = chaveLinha(l);
              return (
                <Linha
                  key={chave}
                  linha={l}
                  colunas={colunas}
                  ativa={ativaVisivel?.linha === chave ? ativaVisivel : null}
                  parada={parada?.linha === chave ? parada.coluna : null}
                  acoes={acoes}
                  tocavel={aoTocarLinha !== undefined}
                  editavel={aoEditar !== undefined}
                  noTab={aoTeclarLinha ? linhaNoTab === chave : null}
                />
              );
            })}
            {visiveis.length === 0 ? (
              <tr><td colSpan={colunas.length} className="px-3 py-10 text-center text-neutral-500">{vazio}</td></tr>
            ) : null}
          </tbody>
          {temTotais ? (
            <tfoot className="sticky bottom-0 z-10">
              <tr className="font-semibold">
                {colunas.map((c, i) => {
                  const conteudo = c.total ? c.total(visiveis) : i === 0 ? `Total: ${visiveis.length} ${rotuloItens(visiveis.length)}` : null;
                  return <td key={c.chave} className={cn("h-11 whitespace-nowrap border-t border-neutral-300 bg-neutral-50 px-3", aDireita(c) && "text-right tabular-nums", i === 0 && PRESA)}>{conteudo}</td>;
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {rodape ? <p className="shrink-0 border-t border-neutral-200 px-3 py-2 text-xs text-neutral-500">{rodape}</p> : null}
    </div>
  );
}

interface PropsLinha<T> {
  linha: T;
  colunas: readonly Coluna<T>[];
  /** Célula em foco ou em edição, se for desta linha. */
  ativa: Ativa | null;
  /** Coluna desta linha que recebe o Tab. */
  parada: string | null;
  acoes: Acoes<T>;
  tocavel: boolean;
  editavel: boolean;
  /** A linha recebe foco: true = é a parada do Tab, false = só pelas setas, null = não recebe. */
  noTab: boolean | null;
}

function LinhaSemMemo<T>({ linha, colunas, ativa, parada, acoes, tocavel, editavel, noTab }: PropsLinha<T>) {
  return (
    <tr
      className={cn("group/linha", tocavel && "cursor-pointer", noTab !== null && "outline-none")}
      {...(noTab === null ? {} : {
        tabIndex: noTab ? 0 : -1,
        onFocus: () => acoes.focarLinha(linha),
        onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => acoes.teclarLinha(linha, e),
      })}
      onClick={tocavel ? (e) => {
        // Links/botões da célula cuidam do próprio clique; selecionar texto não é tocar na linha.
        if (e.target instanceof Element && e.target.closest("a, button")) return;
        if (window.getSelection()?.toString()) return;
        acoes.tocar(linha);
      } : undefined}
    >
      {colunas.map((c, i) => {
        const edicao = editavel ? c.edicao?.(linha) ?? null : null;
        const direita = aDireita(c);
        return (
          <td
            key={c.chave}
            className={cn(CELULA, "h-10 whitespace-nowrap bg-white group-hover/linha:bg-neutral-50", tocavel && "toque group-active/linha:bg-neutral-100", c.longa && LONGA, direita && "text-right tabular-nums", i === 0 && PRESA, c.fixaNoFim && FIXA_NO_FIM, noTab !== null && FOCO_LINHA, edicao && "px-1", c.classe?.(linha))}
          >
            {edicao ? (
              <CelulaEditavel
                edicao={edicao}
                direita={direita}
                editando={ativa?.coluna === c.chave && ativa.editando}
                inicial={ativa?.coluna === c.chave ? ativa.inicial : undefined}
                ativa={ativa?.coluna === c.chave}
                parada={parada === c.chave}
                onAbrir={(inicial) => acoes.abrir(linha, c.chave, inicial)}
                onFocar={() => acoes.focar(linha, c.chave)}
                onConfirmar={(entrada, passo) => acoes.confirmar(linha, c.chave, entrada, passo)}
                onCancelar={(antes) => acoes.cancelar(linha, c.chave, antes)}
                onMover={(passo) => acoes.mover(linha, c.chave, passo)}
              />
            ) : c.render ? c.render(linha) : formatarCelula(c, linha)}
          </td>
        );
      })}
    </tr>
  );
}
// `memo` perde o parâmetro genérico no tipo; o componente é o mesmo.
const Linha = memo(LinhaSemMemo) as typeof LinhaSemMemo;

interface PropsCabecalho<T> {
  coluna: Coluna<T>;
  presa: boolean;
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

function CabecalhoColuna<T>({ coluna: c, presa, linhas, filtros, ordem, aberto, onAbrir, onFechar, onOrdenarTitulo, onOrdenar, onValores, onFaixa }: PropsCabecalho<T>) {
  const botao = useRef<HTMLButtonElement>(null);
  const filtrada = colunaFiltrada(filtros, c);
  const direita = aDireita(c);
  const Seta = ordem === "asc" ? ArrowUp : ArrowDown;

  return (
    <th
      scope="col"
      aria-sort={ordem ? (ordem === "asc" ? "ascending" : "descending") : "none"}
      className={cn("border-b border-neutral-300 bg-white p-0 font-medium", presa && PRESA, c.fixaNoFim && FIXA_NO_FIM)}
    >
      {/* O filtro fica do lado de dentro da coluna: o título alinha com os valores nos dois casos. */}
      <div className={cn("flex items-center", direita ? "flex-row-reverse" : "flex-row")}>
        <button type="button" onClick={onOrdenarTitulo} title={`Ordenar por ${c.rotulo}`}
          className={cn("flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg text-[13px] outline-none hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca", direita ? "pl-1 pr-3" : "pl-3 pr-1", ordem ? "font-semibold text-neutral-900" : "text-neutral-600")}>
          {c.rotulo}
          {ordem ? <Seta aria-hidden className="size-3.5 shrink-0 text-marca-escuro" /> : null}
        </button>
        <button
          ref={botao}
          type="button"
          onClick={onAbrir}
          aria-label={`Filtrar ${c.rotulo}${filtrada ? " (filtro ativo)" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={aberto}
          className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-marca [@media(pointer:coarse)]:size-11",
            filtrada || aberto ? "bg-marca-claro text-marca-escuro" : "text-neutral-500")}
        >
          <ListFilter aria-hidden className="size-3.5" />
        </button>
      </div>
      {aberto ? <FiltroDaColuna coluna={c} linhas={linhas} filtros={filtros} ancora={botao} ordem={ordem} onOrdenar={onOrdenar} onFechar={onFechar} onValores={onValores} onFaixa={onFaixa} /> : null}
    </th>
  );
}

function FiltroDaColuna<T>({ coluna: c, linhas, filtros, ancora, ordem, onOrdenar, onFechar, onValores, onFaixa }: Pick<PropsCabecalho<T>, "coluna" | "linhas" | "filtros" | "ordem" | "onOrdenar" | "onFechar" | "onValores" | "onFaixa"> & { ancora: RefObject<HTMLButtonElement | null> }) {
  const opcoes = useMemo(() => (c.tipo === "texto" ? valoresDaColuna(linhas, c) : []), [linhas, c]);
  const comum = { rotulo: c.rotulo, ancora, ordemAtual: ordem, onOrdenar, onFechar };
  return c.tipo === "texto"
    ? <MenuFiltroColuna {...comum} tipo="valores" opcoes={opcoes} selecionados={filtros.valores[c.chave]} sufixo={c.sufixo ?? ""} onMudar={onValores} />
    : <MenuFiltroColuna {...comum} tipo="faixa" faixa={filtros.faixas[c.chave]} unidade={unidadeDaFaixa(c.tipo)} onMudar={onFaixa} />;
}
