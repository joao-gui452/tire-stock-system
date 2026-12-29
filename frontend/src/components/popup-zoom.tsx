"use client";

import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { caixaFinal } from "@/lib/zoom-geometria";
import { useZoom } from "./zoom-nucleo";

const MARGEM = 12;
const MAX_LARGURA = 1180;
const MAX_ALTURA = 820;

/** Caixa final do popup: quase tela cheia no celular, centralizada e limitada no desktop. */
function medirCaixa() {
  return caixaFinal({ largura: window.innerWidth, altura: window.innerHeight }, MARGEM, MAX_LARGURA, MAX_ALTURA);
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
  const painelRef = useRef<HTMLDivElement>(null);
  const { alvo, aberto, anima, dur, curva, recolhido, fechar } = useZoom({ origem, medir: medirCaixa, onFechado, painelRef });

  if (!alvo) return null;

  return createPortal(
    <div data-camada className="fixed inset-0 z-50">
      <button
        aria-label="Fechar"
        tabIndex={-1}
        onClick={fechar}
        className="absolute inset-0 cursor-default bg-veu/40 backdrop-blur-md"
        style={{ opacity: aberto ? 1 : 0, transition: anima ? `opacity ${dur}ms ease` : "none" }}
      />
      <div
        ref={painelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="absolute overflow-hidden bg-white text-neutral-900 outline-none"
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
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 active:bg-neutral-200"
            >
              <X aria-hidden className="size-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
