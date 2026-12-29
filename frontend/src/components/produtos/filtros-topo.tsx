"use client";

import type { KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/utils";

/** Botão ou link que liga e desliga um recorte da lista. */
export const filtroRapido = (ativo: boolean) => cn(
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-marca",
  ativo ? "border-marca bg-marca-claro text-marca-escuro" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50",
);

/** Campo de busca do topo das listas de produtos (Produtos, Incompletos e Nova venda). */
export function BuscaProdutos({ valor, onMudar, onTeclar }: { valor: string; onMudar: (q: string) => void; onTeclar?: (e: KeyboardEvent<HTMLInputElement>) => void }) {
  return (
    <div className="relative w-full md:mr-auto md:w-auto md:min-w-52 md:max-w-md md:flex-1">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
      <Input className="min-h-11 pl-9" type="search" aria-label="Buscar por nome, código ou medida" placeholder="Nome, código ou medida" autoComplete="off" value={valor} onChange={(e) => onMudar(e.target.value)} onKeyDown={onTeclar} />
    </div>
  );
}
