"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { comUnidade, ROTULO_VAZIO, type Faixa } from "@/lib/tabela-planilha";

const MARGEM_TELA = 8;
const LARGURA_MENU = 288;
/** Acima disso a lista ganha um campo de busca. */
const VALORES_PARA_BUSCA = 8;

interface Posicao {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Calcula a posição fixa do menu a partir do botão: cabe na tela, abre para cima se faltar espaço embaixo. */
function calcularPosicao(botao: HTMLElement): Posicao {
  const r = botao.getBoundingClientRect();
  const largura = Math.min(LARGURA_MENU, window.innerWidth - 2 * MARGEM_TELA);
  const left = Math.max(MARGEM_TELA, Math.min(r.right - largura, window.innerWidth - largura - MARGEM_TELA));
  const abaixo = window.innerHeight - r.bottom - MARGEM_TELA - 4;
  const acima = r.top - MARGEM_TELA - 4;
  if (abaixo >= 280 || abaixo >= acima) return { left, width: largura, top: r.bottom + 4, maxHeight: Math.max(abaixo, 160) };
  return { left, width: largura, bottom: window.innerHeight - r.top + 4, maxHeight: Math.max(acima, 160) };
}

interface PropsBase {
  rotulo: string;
  /** Botão que abriu o menu: âncora da posição e destino do foco ao fechar. */
  ancora: RefObject<HTMLButtonElement | null>;
  ordemAtual: "asc" | "desc" | null;
  onOrdenar: (dir: "asc" | "desc") => void;
  onFechar: () => void;
}

type Props =
  | (PropsBase & { tipo: "valores"; opcoes: readonly string[]; selecionados: readonly string[] | undefined; sufixo: string; onMudar: (v: readonly string[] | undefined) => void })
  | (PropsBase & { tipo: "faixa"; faixa: Faixa | undefined; unidade: string; onMudar: (f: Faixa | undefined) => void });

/**
 * Menu de filtro de uma coluna (AutoFiltro do Excel): ordenar, lista de valores com caixas de seleção
 * ou faixa mínimo/máximo. Aplica na hora. Vai num portal com posição fixa para não ser cortado
 * pelo scroll da tabela; fecha com Esc, clique fora ou rolagem da página.
 */
export function MenuFiltroColuna(props: Props) {
  const { rotulo, ancora, ordemAtual, onOrdenar, onFechar } = props;
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Posicao | null>(null);
  const idTitulo = useId();

  useLayoutEffect(() => {
    if (ancora.current) setPos(calcularPosicao(ancora.current));
  }, [ancora]);

  useEffect(() => {
    const botao = ancora.current;
    const fechar = () => { onFechar(); botao?.focus(); };
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // não fecha o popup da análise junto
      fechar();
    };
    const aoApontar = (e: PointerEvent) => {
      const alvo = e.target;
      if (!(alvo instanceof Node)) return;
      if (menu.current?.contains(alvo) || botao?.contains(alvo)) return;
      onFechar();
    };
    const aoRolar = (e: Event) => { if (!(e.target instanceof Node && menu.current?.contains(e.target))) onFechar(); };
    document.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("pointerdown", aoApontar, true);
    window.addEventListener("scroll", aoRolar, true);
    window.addEventListener("resize", onFechar);
    menu.current?.focus();
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("pointerdown", aoApontar, true);
      window.removeEventListener("scroll", aoRolar, true);
      window.removeEventListener("resize", onFechar);
    };
  }, [ancora, onFechar]);

  if (!pos) return null;
  const numerico = props.tipo === "faixa";
  const btn = "flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-neutral-800 hover:bg-neutral-50 active:bg-neutral-100";

  return createPortal(
    <div
      ref={menu}
      role="dialog"
      aria-labelledby={idTitulo}
      tabIndex={-1}
      style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
      className="surgir z-[60] flex flex-col overflow-hidden rounded-xl border border-neutral-300 bg-white text-neutral-900 shadow-xl focus:outline-none"
    >
      <p id={idTitulo} className="shrink-0 border-b border-neutral-200 px-3 py-2 text-sm font-semibold text-neutral-900">{rotulo}</p>
      <div className="shrink-0 border-b border-neutral-200 p-1">
        <button type="button" onClick={() => onOrdenar("asc")} className={cn(btn, ordemAtual === "asc" && "bg-marca-claro text-marca-escuro")}>
          <ArrowUp aria-hidden className="size-4 shrink-0" /> {numerico ? "Ordenar do menor ao maior" : "Ordenar de A a Z"}
        </button>
        <button type="button" onClick={() => onOrdenar("desc")} className={cn(btn, ordemAtual === "desc" && "bg-marca-claro text-marca-escuro")}>
          <ArrowDown aria-hidden className="size-4 shrink-0" /> {numerico ? "Ordenar do maior ao menor" : "Ordenar de Z a A"}
        </button>
      </div>
      {props.tipo === "faixa" ? (
        <>
          <CorpoFaixa rotulo={rotulo} faixa={props.faixa} unidade={props.unidade} onMudar={props.onMudar} />
          <Rodape onLimpar={props.faixa ? () => props.onMudar(undefined) : null} onFechar={onFechar} />
        </>
      ) : (
        <>
          <CorpoValores rotulo={rotulo} opcoes={props.opcoes} selecionados={props.selecionados} sufixo={props.sufixo} onMudar={props.onMudar} />
          <Rodape onLimpar={props.selecionados ? () => props.onMudar(undefined) : null} onFechar={onFechar} />
        </>
      )}
    </div>,
    document.body,
  );
}

const rotuloDoValor = (v: string, sufixo: string): string => (v === "" ? ROTULO_VAZIO : comUnidade(v, sufixo));

const CAMPO = "min-h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus:border-marca focus:outline-none";

export function CorpoFaixa({ rotulo, faixa, unidade, onMudar }: { rotulo: string; faixa: Faixa | undefined; unidade: string; onMudar: (f: Faixa | undefined) => void }) {
  const atual = faixa ?? { min: "", max: "" };
  const muda = (parcial: Partial<Faixa>) => {
    const nova = { ...atual, ...parcial };
    onMudar(nova.min.trim() === "" && nova.max.trim() === "" ? undefined : nova);
  };
  return (
      <div className="space-y-2 overflow-y-auto p-3">
        <label className="block text-xs font-semibold text-neutral-600">
          Mínimo{unidade}
          <input inputMode="decimal" aria-label={`${rotulo}: mínimo`} value={atual.min} onChange={(e) => muda({ min: e.target.value })} className={cn(CAMPO, "mt-1")} />
        </label>
        <label className="block text-xs font-semibold text-neutral-600">
          Máximo{unidade}
          <input inputMode="decimal" aria-label={`${rotulo}: máximo`} value={atual.max} onChange={(e) => muda({ max: e.target.value })} className={cn(CAMPO, "mt-1")} />
        </label>
      </div>
  );
}

export function CorpoValores({ rotulo, opcoes, selecionados, sufixo, onMudar }: { rotulo: string; opcoes: readonly string[]; selecionados: readonly string[] | undefined; sufixo: string; onMudar: (v: readonly string[] | undefined) => void }) {
  const [busca, setBusca] = useState("");
  const marcados = useMemo(() => new Set(selecionados ?? opcoes), [selecionados, opcoes]);
  const termo = busca.trim().toLowerCase();
  const visiveis = useMemo(
    () => (termo ? opcoes.filter((o) => rotuloDoValor(o, sufixo).toLowerCase().includes(termo)) : opcoes),
    [opcoes, termo, sufixo],
  );

  /** Guarda a seleção; marcar tudo equivale a "sem filtro". */
  const aplicar = (set: Set<string>) => onMudar(opcoes.every((o) => set.has(o)) ? undefined : opcoes.filter((o) => set.has(o)));
  const alternar = (v: string) => {
    const set = new Set(marcados);
    if (!set.delete(v)) set.add(v);
    aplicar(set);
  };
  const todosVisiveisMarcados = visiveis.length > 0 && visiveis.every((o) => marcados.has(o));
  const alternarVisiveis = () => {
    const set = new Set(marcados);
    for (const o of visiveis) { if (todosVisiveisMarcados) set.delete(o); else set.add(o); }
    aplicar(set);
  };
  const linha = "flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm text-neutral-800 hover:bg-neutral-50 active:bg-neutral-100";

  return (
    <>
      {opcoes.length > VALORES_PARA_BUSCA ? (
        <div className="shrink-0 p-2">
          <input type="search" aria-label={`Buscar em ${rotulo}`} placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} className={CAMPO} />
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        <label className={cn(linha, "font-semibold")}>
          <input type="checkbox" checked={todosVisiveisMarcados} onChange={alternarVisiveis} className="h-5 w-5 accent-marca" />
          {termo ? "Selecionar resultados da busca" : "Selecionar tudo"}
        </label>
        {visiveis.map((o) => (
          <label key={o} className={linha}>
            <input type="checkbox" checked={marcados.has(o)} onChange={() => alternar(o)} className="h-5 w-5 shrink-0 accent-marca" />
            <span className={cn("min-w-0 break-words", o === "" && "italic text-neutral-500")}>{rotuloDoValor(o, sufixo)}</span>
          </label>
        ))}
        {visiveis.length === 0 ? <p className="px-3 py-4 text-center text-sm text-neutral-500">Nenhum valor encontrado.</p> : null}
      </div>
    </>
  );
}

function Rodape({ onLimpar, onFechar }: { onLimpar: (() => void) | null; onFechar: () => void }) {
  return (
    <div className="flex shrink-0 justify-end gap-2 border-t border-neutral-200 p-2">
      <button type="button" disabled={!onLimpar} onClick={onLimpar ?? undefined} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100 disabled:text-neutral-300">
        Limpar
      </button>
      <button type="button" onClick={onFechar} className="min-h-10 rounded-lg bg-marca px-4 text-sm font-semibold text-white active:opacity-80">
        OK
      </button>
    </div>
  );
}
