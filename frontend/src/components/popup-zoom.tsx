"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Fase = "inicio" | "aberto" | "fechando";
interface Caixa { x: number; y: number; w: number; h: number }

const DUR_ABRIR_MS = 620;
const DUR_FECHAR_MS = 420;
const MARGEM = 12;
const MAX_LARGURA = 1180;
const MAX_ALTURA = 820;

/** Caixa final do popup: quase tela cheia no celular, centralizada e limitada no desktop. */
function caixaFinal(): Caixa {
  const w = Math.min(MAX_LARGURA, window.innerWidth - MARGEM * 2);
  const h = Math.min(MAX_ALTURA, window.innerHeight - MARGEM * 2);
  return { x: (window.innerWidth - w) / 2, y: (window.innerHeight - h) / 2, w, h };
}

function caixaDe(el: DOMRect | null): Caixa {
  if (!el) return { x: window.innerWidth / 2 - 1, y: window.innerHeight / 2 - 1, w: 2, h: 2 };
  return { x: el.left, y: el.top, w: Math.max(el.width, 1), h: Math.max(el.height, 1) };
}

/**
 * Popup que "cresce" a partir do elemento clicado (transição zoom): o painel nasce do tamanho e da
 * posição do cartão e se expande até a caixa final; ao fechar, volta para ele. É uma técnica FLIP
 * (First, Last, Invert, Play): mede o início e o fim e anima só `transform`, que o navegador faz na
 * GPU. Respeita "reduzir movimento" do sistema, fecha com Esc e clique fora, e trava o scroll da página.
 */
export function PopupZoom({ origem, titulo, subtitulo, onFechado, children }: {
  /** Retângulo do elemento clicado (getBoundingClientRect); null = nasce do centro. */
  origem: DOMRect | null;
  titulo: string;
  subtitulo?: string;
  /** Chamado depois da animação de saída, quando o pai pode desmontar o popup. */
  onFechado: () => void;
  children: ReactNode;
}) {
  const [fase, setFase] = useState<Fase>("inicio");
  const [alvo, setAlvo] = useState<Caixa | null>(null);
  const [de] = useState<Caixa>(() => caixaDe(origem));
  const reduzido = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fechandoRef = useRef(false);

  useLayoutEffect(() => {
    reduzido.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setAlvo(caixaFinal());
    const aoRedimensionar = () => setAlvo(caixaFinal());
    window.addEventListener("resize", aoRedimensionar);
    return () => window.removeEventListener("resize", aoRedimensionar);
  }, []);

  // Dois requestAnimationFrame: o 1º pinta o estado "inicio"; o 2º troca para "aberto" e dispara a transição.
  useEffect(() => {
    if (!alvo || fase !== "inicio") return;
    if (reduzido.current) { setFase("aberto"); return; }
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setFase("aberto")); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [alvo, fase]);

  const fechar = useCallback(() => {
    if (fechandoRef.current) return;
    fechandoRef.current = true;
    if (reduzido.current) { onFechado(); return; }
    setFase("fechando");
    timer.current = setTimeout(onFechado, DUR_FECHAR_MS + 40);
  }, [onFechado]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    window.addEventListener("keydown", aoTeclar);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      document.body.style.overflow = overflowAnterior;
      clearTimeout(timer.current);
    };
  }, [fechar]);

  if (!alvo) return null;

  const aberto = fase === "aberto";
  const curva = fase === "fechando" ? "cubic-bezier(0.4, 0, 0.2, 1)" : "cubic-bezier(0.32, 0.72, 0, 1)";
  const dur = fase === "fechando" ? DUR_FECHAR_MS : DUR_ABRIR_MS;
  const anima = !reduzido.current;
  const recolhido = `translate(${de.x - alvo.x}px, ${de.y - alvo.y}px) scale(${de.w / alvo.w}, ${de.h / alvo.h})`;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <button
        aria-label="Fechar"
        tabIndex={-1}
        onClick={fechar}
        className="absolute inset-0 cursor-default bg-neutral-900/40 backdrop-blur-md"
        style={{ opacity: aberto ? 1 : 0, transition: anima ? `opacity ${dur}ms ease` : "none" }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="absolute overflow-hidden bg-white text-neutral-900"
        style={{
          left: alvo.x, top: alvo.y, width: alvo.w, height: alvo.h,
          transformOrigin: "0 0",
          willChange: "transform",
          transform: aberto ? "none" : recolhido,
          borderRadius: aberto ? 20 : 48,
          boxShadow: aberto ? "0 30px 80px rgba(0,0,0,0.35)" : "none",
          transition: anima ? `transform ${dur}ms ${curva}, border-radius ${dur}ms ${curva}, box-shadow ${dur}ms ease` : "none",
        }}
      >
        {/* O conteúdo aparece só depois que o painel quase terminou de crescer; some rápido ao fechar. */}
        <div
          className="absolute inset-0 flex flex-col"
          style={{ opacity: aberto ? 1 : 0, transition: anima ? (aberto ? "opacity 260ms ease 200ms" : "opacity 120ms ease") : "none" }}
        >
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-neutral-200 px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-extrabold">{titulo}</h2>
              {subtitulo ? <p className="truncate text-xs text-neutral-500">{subtitulo}</p> : null}
            </div>
            <button
              onClick={fechar}
              aria-label="Fechar"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl text-neutral-600 active:bg-neutral-200"
            >
              ✕
            </button>
          </header>
          <div className="min-h-0 flex-1">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
