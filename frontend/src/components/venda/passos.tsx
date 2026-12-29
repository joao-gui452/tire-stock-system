"use client";

import type { ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export const BOTAO_PASSO = "flex size-11 shrink-0 items-center justify-center rounded-xl border border-neutral-300 bg-white text-neutral-900 outline-none hover:bg-neutral-50 active:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-marca disabled:border-neutral-200 disabled:bg-transparent disabled:text-neutral-400 touch-manipulation";

/** Menos, quantidade e mais. `children` troca o número por um campo. */
export function Passos({ nome, quantidade, saldo, minimo = 0, onTirar, onSomar, foraDoTab = false, className, children }: {
  nome: string;
  quantidade: number;
  saldo: number;
  /** Menor quantidade a que o "menos" chega; 0 tira o produto da venda. */
  minimo?: number;
  onTirar: () => void;
  onSomar: () => void;
  /** Dentro da tabela o teclado usa a própria linha. */
  foraDoTab?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const tab = foraDoTab ? { tabIndex: -1 } : {};
  const noLimite = quantidade >= saldo;
  return (
    <span className={cn("inline-flex items-center", className)}>
      <button type="button" {...tab} onClick={onTirar} disabled={quantidade <= minimo} aria-label={`Tirar um: ${nome}`} className={BOTAO_PASSO}><Minus aria-hidden className="size-4" /></button>
      {children ?? <span className="min-w-9 text-center text-base font-bold tabular-nums text-neutral-900">{quantidade}</span>}
      <button type="button" {...tab} onClick={onSomar} disabled={noLimite} aria-label={`Mais um: ${nome}`} title={noLimite ? `Só há ${saldo} em estoque` : undefined} className={BOTAO_PASSO}><Plus aria-hidden className="size-4" /></button>
    </span>
  );
}
