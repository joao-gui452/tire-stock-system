"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, type LucideIcon } from "lucide-react";
import {
  DIAS_SEMANA, dataPorExtenso, dentroDosLimites, limitar, mesmoMes, moverPorTecla, posicionarCalendario, semanasDoMes, somarMeses, tituloDoMes,
  type Limites,
} from "@/lib/calendario";
import { cn } from "@/lib/utils";
import { dataLocalISO } from "@/lib/venda-calculos";

interface Props extends Limites {
  /** Data escolhida (ISO) ou "". */
  valor: string;
  onEscolher: (iso: string) => void;
}

const FOCO = "focus:outline-none focus-visible:ring-2 focus-visible:ring-marca";

/** Um mês por vez, em português. Só o dia "em foco" entra na ordem do Tab; as setas andam entre os dias. */
export function Calendario({ valor, onEscolher, min, max }: Props) {
  const limites: Limites = { min, max };
  const hoje = dataLocalISO();
  const idTitulo = useId();
  const [dia, setDia] = useState(() => limitar(valor || hoje, limites));
  const grade = useRef<HTMLDivElement>(null);
  /** Ao abrir e ao andar pelo teclado o foco vai para o dia; ao trocar de mês pelos botões ele fica no botão. */
  const levarFoco = useRef(true);

  useEffect(() => {
    if (!levarFoco.current) return;
    // Na abertura o painel ainda está invisível enquanto é medido, e elemento invisível não recebe foco.
    const quadro = requestAnimationFrame(() => {
      levarFoco.current = false;
      grade.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(quadro);
  }, [dia]);

  const aoTeclar = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const destino = moverPorTecla(dia, e.key, e.shiftKey);
    if (destino === null) return;
    e.preventDefault();
    levarFoco.current = true;
    setDia(limitar(destino, limites));
  };

  const botaoMes = (rotulo: string, meses: number, Icone: LucideIcon) => {
    const destino = limitar(somarMeses(dia, meses), limites);
    // Parado no limite. `aria-disabled` em vez de `disabled` para o botão não perder o foco ao chegar lá.
    const parado = mesmoMes(destino, dia);
    return (
      <button
        type="button"
        aria-label={rotulo}
        aria-disabled={parado}
        onClick={() => { if (!parado) setDia(destino); }}
        className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-xl toque", FOCO, parado ? "cursor-default text-neutral-300" : "text-neutral-700 hover:bg-neutral-100 active:bg-neutral-200")}
      >
        <Icone aria-hidden className="size-5" />
      </button>
    );
  };

  const hojePermitido = dentroDosLimites(hoje, limites);

  return (
    <div className="select-none">
      <div className="flex items-center">
        {botaoMes("Ano anterior", -12, ChevronsLeft)}
        {botaoMes("Mês anterior", -1, ChevronLeft)}
        <p id={idTitulo} aria-live="polite" className="min-w-0 flex-1 text-center text-sm font-bold text-neutral-900">{tituloDoMes(dia)}</p>
        {botaoMes("Próximo mês", 1, ChevronRight)}
        {botaoMes("Próximo ano", 12, ChevronsRight)}
      </div>

      <div ref={grade} role="grid" aria-labelledby={idTitulo} onKeyDown={aoTeclar}>
        <div role="row" className="grid grid-cols-7">
          {DIAS_SEMANA.map((d) => (
            <span key={d} role="columnheader" aria-label={d} className="flex h-8 items-center justify-center text-xs font-medium text-neutral-500">{d.slice(0, 3)}</span>
          ))}
        </div>
        {semanasDoMes(dia).map((semana, i) => (
          <div key={i} role="row" className="grid grid-cols-7">
            {semana.map((d) => {
              const permitido = dentroDosLimites(d, limites);
              const escolhido = d === valor;
              const ehHoje = d === hoje;
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  tabIndex={d === dia ? 0 : -1}
                  disabled={!permitido}
                  aria-label={dataPorExtenso(d)}
                  aria-selected={escolhido}
                  aria-current={ehHoje ? "date" : undefined}
                  onClick={() => onEscolher(d)}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-xl text-sm toque focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--cor-superficie))]",
                    FOCO,
                    !permitido ? "text-neutral-400 line-through decoration-1"
                      : escolhido ? "bg-marca font-bold text-white"
                      : cn("hover:bg-neutral-100 active:bg-neutral-200", mesmoMes(d, dia) ? "font-medium text-neutral-900" : "text-neutral-500"),
                    ehHoje && !escolhido && "border-2 border-marca font-bold",
                    ehHoje && !escolhido && permitido && "text-marca-escuro",
                  )}
                >
                  {Number(d.slice(8))}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-1 flex justify-end border-t border-neutral-200 pt-1">
        <button
          type="button"
          disabled={!hojePermitido}
          onClick={() => onEscolher(hoje)}
          className={cn("min-h-11 rounded-xl px-4 text-sm font-semibold toque", FOCO, hojePermitido ? "text-marca-escuro hover:bg-marca-claro active:bg-marca-claro" : "text-neutral-400")}
        >
          Hoje
        </button>
      </div>
    </div>
  );
}

/**
 * Calendário colado ao campo (telas médias e grandes; no celular ele vai na Folha). Fica no <body> para nenhum
 * contêiner cortar e para o <label> em volta do campo não receber os cliques. Acompanha a rolagem.
 */
export function CalendarioFlutuante({ campo, botao, titulo, onFechar, ...calendario }: Props & {
  campo: RefObject<HTMLElement | null>;
  botao: RefObject<HTMLElement | null>;
  titulo: string;
  onFechar: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const fechar = useRef(onFechar);
  fechar.current = onFechar;

  useLayoutEffect(() => {
    const posicionar = () => {
      if (!campo.current || !painel.current) return;
      const r = campo.current.getBoundingClientRect();
      // O campo saiu da tela com a rolagem: não há mais a que ficar colado.
      if (r.bottom < 0 || r.top > window.innerHeight) { fechar.current(); botao.current?.focus({ preventScroll: true }); return; }
      const { offsetWidth: largura, offsetHeight: altura } = painel.current;
      setPos(posicionarCalendario(r, { largura, altura }, { largura: document.documentElement.clientWidth, altura: window.innerHeight }));
    };
    posicionar();
    window.addEventListener("scroll", posicionar, true);
    window.addEventListener("resize", posicionar);
    return () => {
      window.removeEventListener("scroll", posicionar, true);
      window.removeEventListener("resize", posicionar);
    };
  }, [campo, botao]);

  useEffect(() => {
    const aoTeclar = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // não fecha junto o popup em que o campo estiver
      fechar.current();
      botao.current?.focus({ preventScroll: true });
    };
    const aoApontar = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || painel.current?.contains(e.target) || botao.current?.contains(e.target)) return;
      fechar.current();
    };
    document.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("pointerdown", aoApontar, true);
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("pointerdown", aoApontar, true);
    };
  }, [botao]);

  /** O Tab dá a volta dentro do calendário em vez de cair no fim da página. */
  const prenderTab = (e: KeyboardEvent): void => {
    if (e.key !== "Tab") return;
    const focaveis = [...(painel.current?.querySelectorAll<HTMLElement>("button:not([disabled]):not([tabindex='-1'])") ?? [])];
    const ponta = e.shiftKey ? focaveis[0] : focaveis.at(-1);
    if (document.activeElement !== ponta && document.activeElement !== painel.current) return;
    e.preventDefault();
    (e.shiftKey ? focaveis.at(-1) : focaveis[0])?.focus();
  };

  return createPortal(
    <div
      ref={painel}
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      tabIndex={-1}
      onKeyDown={prenderTab}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
      className="surgir fixed z-[60] max-h-[calc(100dvh-1rem)] w-[21rem] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-2xl border border-neutral-300 bg-white p-3 text-neutral-900 shadow-xl focus:outline-none"
    >
      <Calendario {...calendario} />
    </div>,
    document.body,
  );
}
