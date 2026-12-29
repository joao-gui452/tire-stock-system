"use client";

import { useLayoutEffect, useRef } from "react";
import { Pencil, Plus } from "lucide-react";
import type { Produto } from "@borracharia/shared";
import { IndicadorAba } from "@/components/ui";
import { produtosDaAba, type Aba } from "@/lib/categorias";
import { movimentoReduzido } from "@/lib/movimento";
import { cn } from "@/lib/utils";

const FOCO = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca";

/** Categorias em uma linha, com a contagem de `produtos` em cada uma. `aba` nula = "Todos". */
export function AbasProdutos({ abas, aba, produtos, onEscolher, onEditar, onNova }: {
  abas: readonly Aba[];
  aba: Aba | null;
  produtos: readonly Produto[];
  onEscolher: (aba: Aba | null) => void;
  onEditar?: ((aba: Aba) => void) | undefined;
  onNova?: (() => void) | undefined;
}) {
  const fileira = useRef<HTMLDivElement>(null);
  const abriu = useRef(false);
  // Aba vinda da URL (ou recém-criada) pode estar fora da parte visível. Rola só a fileira, nunca a página.
  useLayoutEffect(() => {
    const caixa = fileira.current;
    const ativa = caixa?.querySelector<HTMLElement>("[data-aba-ativa]");
    if (!caixa || !ativa) return;
    caixa.scrollTo({ left: ativa.offsetLeft - (caixa.clientWidth - ativa.offsetWidth) / 2, behavior: abriu.current && !movimentoReduzido() ? "smooth" : "instant" });
    abriu.current = true;
  }, [aba?.id]);

  return (
    <div className="flex shrink-0 items-stretch border-b border-neutral-200">
      <div ref={fileira} role="group" aria-label="Categoria" className="sem-barra relative flex min-w-0 flex-1 overflow-x-auto px-2 md:px-1">
        <BotaoAba rotulo="Todos" total={produtos.length} ativa={!aba} onEscolher={() => onEscolher(null)} />
        {abas.map((a) => (
          <BotaoAba key={a.id} rotulo={a.rotulo} total={produtosDaAba(produtos, a).length} ativa={a === aba} onEscolher={() => onEscolher(a)} onEditar={onEditar ? () => onEditar(a) : undefined} />
        ))}
        <IndicadorAba />
      </div>
      {onNova ? (
        <button type="button" onClick={onNova} className={cn("flex min-h-11 shrink-0 items-center gap-1 border-l border-neutral-200 px-3.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100", FOCO)}>
          <Plus aria-hidden className="size-4" /> <span className="sr-only md:not-sr-only">Categoria</span>
        </button>
      ) : null}
    </div>
  );
}

function BotaoAba({ rotulo, total, ativa, onEscolher, onEditar }: { rotulo: string; total: number; ativa: boolean; onEscolher: () => void; onEditar?: (() => void) | undefined }) {
  return (
    <div data-aba-ativa={ativa || undefined} className="flex shrink-0 items-center pb-0.5">
      <button type="button" aria-pressed={ativa} onClick={onEscolher} className={cn("flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-t-lg px-3 text-sm", ativa ? "font-semibold text-neutral-900" : "text-neutral-600 hover:text-neutral-900", FOCO)}>
        {rotulo} <span className="text-xs font-normal tabular-nums text-neutral-500">{total}</span>
      </button>
      {ativa && onEditar ? (
        <button type="button" onClick={onEditar} aria-label={`Editar categoria ${rotulo}`} title="Editar categoria" className={cn("-ml-2 flex min-h-11 min-w-9 items-center justify-center rounded-t-lg text-neutral-500 hover:text-neutral-900 [@media(pointer:coarse)]:min-w-11", FOCO)}>
          <Pencil aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
