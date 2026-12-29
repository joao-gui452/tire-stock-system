"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { iniciarRastreioToque, origemDoUltimoToque } from "@/lib/ultimo-toque";
import { useZoom } from "./zoom-nucleo";

interface Aberta { origem: DOMRect | null; chave: number }

/**
 * Folha (popup padrão do sistema): cresce a partir de onde o usuário tocou (transição zoom) e volta
 * ao fechar. No celular fica ancorada embaixo, quase tela cheia; no desktop vira modal central.
 * A API é controlada pelo pai (`aberta`), mas o componente fica montado durante a animação de saída.
 */
export function Folha({ aberta, titulo, onFechar, children }: { aberta: boolean; titulo: string; onFechar: () => void; children: ReactNode }) {
  const [montada, setMontada] = useState<Aberta | null>(null);

  useEffect(() => { iniciarRastreioToque(); }, []);

  // A origem é lida ao abrir: o último toque guardado pelo rastreador global (ou o centro, se não houver).
  useEffect(() => {
    if (aberta) setMontada((m) => ({ origem: origemDoUltimoToque(), chave: (m?.chave ?? 0) + 1 }));
  }, [aberta]);

  if (!montada) return null;
  return (
    <FolhaPainel
      key={montada.chave}
      origem={montada.origem}
      titulo={titulo}
      fechando={!aberta}
      onFechar={onFechar}
      onFechado={() => setMontada((m) => (m?.chave === montada.chave ? null : m))}
    >
      {children}
    </FolhaPainel>
  );
}

function FolhaPainel({ origem, titulo, fechando, onFechar, onFechado, children }: {
  origem: DOMRect | null;
  titulo: string;
  fechando: boolean;
  onFechar: () => void;
  onFechado: () => void;
  children: ReactNode;
}) {
  const painelRef = useRef<HTMLDivElement>(null);
  const medir = () => {
    const r = painelRef.current?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top, w: Math.max(r.width, 1), h: Math.max(r.height, 1) } : null;
  };
  const { alvo, aberto, anima, dur, curva, recolhido, fechar } = useZoom({ origem, medir, onFechado, aoPedirFechar: onFechar, painelRef });

  // O pai controla `aberta`; quando vira false, roda a animação de saída.
  useEffect(() => { if (fechando) fechar(); }, [fechando, fechar]);

  return createPortal(
    <div data-camada className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <button
        aria-label="Fechar"
        tabIndex={-1}
        onClick={onFechar}
        className="pointer-events-auto absolute inset-0 cursor-default bg-veu/40 backdrop-blur-md"
        style={{ opacity: aberto ? 1 : 0, transition: anima ? `opacity ${dur}ms ease` : "none" }}
      />
      <div
        ref={painelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="pointer-events-auto relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-neutral-900 outline-none md:max-w-lg md:rounded-3xl"
        style={{
          transformOrigin: "0 0",
          willChange: "transform",
          // Antes de medir (alvo nulo) fica invisível para não piscar na posição final.
          visibility: alvo ? "visible" : "hidden",
          transform: alvo && !aberto ? recolhido : "none",
          boxShadow: aberto ? "0 30px 80px rgba(0,0,0,0.35)" : "none",
          transition: anima ? `transform ${dur}ms ${curva}, box-shadow ${dur}ms ease` : "none",
        }}
      >
        <div
          className="flex min-h-0 flex-1 flex-col"
          style={{ opacity: aberto ? 1 : 0, transition: anima ? (aberto ? "opacity 260ms ease 200ms" : "opacity 120ms ease") : "none" }}
        >
          <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-5">
            <h2 className="text-lg font-bold">{titulo}</h2>
            <button
              type="button"
              onClick={onFechar}
              aria-label="Fechar"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-700 active:bg-neutral-200"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <div className="pb-seguro min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-2">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
