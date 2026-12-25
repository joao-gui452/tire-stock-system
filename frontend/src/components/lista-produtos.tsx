"use client";

import { useEffect, useRef } from "react";
import { Pencil, Search } from "lucide-react";
import type { Produto } from "@borracharia/shared";
import { Input } from "@/components/ui";
import { produtosDaAba, type Aba } from "@/lib/categorias";
import { cn } from "@/lib/utils";

/** Partes comuns das telas que listam produtos em abas por tipo (/produtos e /produtos/incompletos). */

/**
 * Altura = tela menos o espaçamento do AppShell (celular: 1rem em cima e 5.75rem embaixo, onde fica a
 * navegação, mais a área segura; desktop: 2rem + 2rem). Assim só a tabela rola. O mínimo cobre o
 * celular deitado: aí a página rola em vez de espremer a tabela.
 */
export const ALTURA_TELA = "flex h-[calc(100dvh-6.75rem-env(safe-area-inset-bottom))] min-h-[28rem] flex-col gap-3 md:h-[calc(100dvh-4rem)]";
export const MOLDURA_TABELA = "min-h-0 flex-1 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm";

export function BuscaProdutos({ valor, onMudar }: { valor: string; onMudar: (q: string) => void }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
      <Input className="pl-10" type="search" aria-label="Buscar por nome ou código" placeholder="Nome ou código" value={valor} onChange={(e) => onMudar(e.target.value)} />
    </div>
  );
}

/** Fileira de abas com a contagem de `produtos` em cada uma. `aba` nula = "Todos". */
export function AbasProdutos({ abas, aba, produtos, onEscolher, onEditar }: {
  abas: readonly Aba[];
  aba: Aba | null;
  produtos: readonly Produto[];
  onEscolher: (aba: Aba | null) => void;
  onEditar?: ((aba: Aba) => void) | undefined;
}) {
  return (
    <div role="group" aria-label="Tipo de produto" className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
      <BotaoAba rotulo="Todos" total={produtos.length} ativa={!aba} onEscolher={() => onEscolher(null)} />
      {abas.map((a) => (
        <BotaoAba
          key={a.id}
          rotulo={a.rotulo}
          total={produtosDaAba(produtos, a).length}
          ativa={a === aba}
          onEscolher={() => onEscolher(a)}
          onEditar={onEditar ? () => onEditar(a) : undefined}
        />
      ))}
    </div>
  );
}

function BotaoAba({ rotulo, total, ativa, onEscolher, onEditar }: { rotulo: string; total: number; ativa: boolean; onEscolher: () => void; onEditar?: (() => void) | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  // Aba vinda da URL (ou recém-criada) pode estar fora da parte visível da fileira.
  useEffect(() => { if (ativa) ref.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [ativa]);
  return (
    <div ref={ref} className={cn("flex shrink-0 items-center rounded-xl border", ativa ? "border-marca bg-marca text-white" : "border-neutral-300 bg-white text-neutral-800")}>
      <button type="button" aria-pressed={ativa} onClick={onEscolher} className="flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-semibold">
        {rotulo} <span className={cn("text-xs font-medium", ativa ? "text-white" : "text-neutral-500")}>{total}</span>
      </button>
      {ativa && onEditar ? (
        <button type="button" onClick={onEditar} aria-label={`Editar categoria ${rotulo}`} title="Editar categoria" className="flex min-h-11 min-w-11 items-center justify-center rounded-r-xl border-l border-white/30 active:bg-marca-escuro">
          <Pencil className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
