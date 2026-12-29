"use client";

import { Plus } from "lucide-react";
import type { Categoria } from "@borracharia/shared";
import { resumoDoProduto } from "@/components/produtos/cartao";
import { EstoqueNaVenda, type LinhaCatalogo } from "@/components/venda/colunas";
import { BOTAO_PASSO, Passos } from "@/components/venda/passos";
import { cn, formatarMoeda } from "@/lib/utils";
import { useVenda } from "@/store/venda-store";

/**
 * Produto na lista do celular: tocar em qualquer ponto põe um na venda. O canto dos botões tem lugar reservado,
 * então o cartão não muda de tamanho e o segundo toque cai no mesmo produto.
 */
export function CartaoCatalogo({ p, categoria }: { p: LinhaCatalogo; categoria: Categoria | undefined }) {
  const { somar, tirar } = useVenda.getState();
  const naVenda = p.naVenda ?? 0;
  const apagado = p.saldo <= 0 && naVenda === 0;
  return (
    <div className={cn("relative", naVenda > 0 && "bg-marca-claro")}>
      <button
        type="button"
        disabled={apagado}
        aria-label={`${p.nome}, ${p.precoTabela === null ? "sem preço" : formatarMoeda(p.precoTabela)}, ${p.saldo <= 0 ? "sem estoque" : `${p.saldo} em estoque`}${naVenda > 0 ? `, ${naVenda} na venda` : ""}. Pôr na venda`}
        onClick={() => somar(p)}
        className={cn("block w-full touch-manipulation select-none px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca", apagado ? "text-neutral-500" : "text-neutral-900 active:bg-neutral-100")}
      >
        <span className="line-clamp-2 font-medium leading-snug">{p.nome}</span>
        <span className="mt-0.5 block min-h-11 pr-[8.5rem] text-sm">
          <span className={cn("block truncate", apagado ? "text-neutral-500" : "text-neutral-600")}>{resumoDoProduto(p, categoria)}</span>
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className={cn(p.precoTabela !== null && "text-base font-semibold")}>{p.precoTabela === null ? "Sem preço" : formatarMoeda(p.precoTabela)}</span>
            <span className={apagado ? undefined : "text-neutral-600"}><EstoqueNaVenda p={p} unidade=" em estoque" /></span>
          </span>
        </span>
      </button>
      {naVenda > 0
        ? <Passos nome={p.nome} quantidade={naVenda} saldo={p.saldo} onTirar={() => tirar(p.id)} onSomar={() => somar(p)} className="absolute bottom-3 right-3" />
        : apagado ? null : <span aria-hidden className={cn(BOTAO_PASSO, "pointer-events-none absolute bottom-3 right-3 text-marca-escuro")}><Plus className="size-4" /></span>}
    </div>
  );
}
