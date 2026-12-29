"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Espera dos dados. Só aparece se passar de um instante: resposta rápida não pisca na tela. Com `linhas`, desenha
 * blocos do tamanho de cartões no lugar da lista, para o que vem embaixo não pular quando ela chegar.
 */
export function Carregando({ linhas = 0, className }: { linhas?: number; className?: string }) {
  if (linhas === 0) return <p role="status" className={cn("surgir-depois text-neutral-500", className)}>Carregando…</p>;
  return (
    <div role="status" className={cn("surgir-depois space-y-2", className)}>
      <span className="sr-only">Carregando…</span>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} aria-hidden className="flex min-h-20 flex-col justify-center gap-2 rounded-2xl border border-neutral-200 bg-white px-4">
          <div className="h-3.5 w-1/2 rounded bg-neutral-100" />
          <div className="h-3 w-1/3 rounded bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}

/** Classe do conteúdo que substituiu um "carregando": aparece com um fade. Dados já guardados aparecem direto. */
export function useSurgir(carregando: boolean): string {
  const [esperou, setEsperou] = useState(carregando);
  if (carregando && !esperou) setEsperou(true);
  return esperou && !carregando ? "surgir" : "";
}
