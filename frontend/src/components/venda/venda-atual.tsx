"use client";

import { useRef } from "react";
import Link from "@/components/link";
import { toast } from "sonner";
import { Botao } from "@/components/ui";
import { SeletorCliente } from "@/components/seletor-cliente";
import { ItemDaVenda } from "@/components/venda/item";
import { useFinalizarVenda } from "@/hooks/use-finalizar-venda";
import { cn, formatarMoeda } from "@/lib/utils";
import { resumirCarrinho } from "@/lib/venda-calculos";
import type { LinhaVenda } from "@/lib/venda-itens";
import { useAuthStore } from "@/store/auth-store";
import { useVenda } from "@/store/venda-store";

/** Itens, cliente, total e finalizar. No computador é o painel ao lado do catálogo; no celular, o conteúdo da folha. */
export function VendaAtual({ linhas, conferida, naFolha = false }: {
  linhas: readonly LinhaVenda[];
  /** O catálogo já carregou, então preço e estoque são os atuais. */
  conferida: boolean;
  naFolha?: boolean;
}) {
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { cliente, enviando, erro, semResposta, tentou, ultimo, escolherCliente } = useVenda();
  const finalizar = useFinalizarVenda();
  const raiz = useRef<HTMLDivElement>(null);
  const resumo = resumirCarrinho(linhas);

  async function aoFinalizar() {
    if (await finalizar(linhas)) return;
    // Espera a tela marcar os campos para levar a pessoa ao primeiro que falta.
    requestAnimationFrame(() => raiz.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  }

  return (
    <div ref={raiz} className={cn("flex flex-col", naFolha ? "-mx-3" : "min-h-0 flex-1")}>
      {/* Pedido no ar: nada muda até a resposta. */}
      <fieldset disabled={enviando} className={cn("min-w-0", naFolha ? "" : "min-h-0 flex-1 overflow-y-auto")}>
        <legend className="sr-only">Itens da venda</legend>
        {linhas.length === 0 ? <p className="px-6 py-10 text-center text-neutral-500">Toque num produto para pôr na venda.</p> : (
          <ul className="divide-y divide-neutral-200">
            {linhas.map((l) => <ItemDaVenda key={l.item.produtoId} linha={l} cobrar={tentou} emFoco={ultimo === l.item.produtoId} />)}
          </ul>
        )}
      </fieldset>

      <div className={cn("shrink-0 space-y-3 border-t border-neutral-200 bg-white p-3", naFolha && "pb-seguro sticky bottom-[calc(-0.5rem-env(safe-area-inset-bottom))]")}>
        <fieldset disabled={enviando} className="min-w-0">
          <legend className="sr-only">Cliente (opcional)</legend>
          <SeletorCliente valor={cliente} onChange={escolherCliente} />
        </fieldset>
        <div className="flex items-end justify-between gap-3">
          <p>
            <span className="block text-sm text-neutral-600">Total</span>
            <output className="block text-2xl font-bold leading-tight tabular-nums">{formatarMoeda(resumo.total)}</output>
          </p>
          {ehDono && linhas.length > 0 ? (
            <p className="text-right text-xs text-neutral-500">
              Lucro estimado {formatarMoeda(resumo.lucro)}
              {resumo.itensSemCusto > 0 ? <span className="block">{resumo.itensSemCusto === 1 ? "1 item sem custo" : `${resumo.itensSemCusto} itens sem custo`}</span> : null}
            </p>
          ) : null}
        </div>
        {semResposta && !enviando ? (
          <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            O servidor não respondeu, e a venda pode ter sido registrada. Confira no <Link href="/vendas" className="font-semibold underline">histórico de vendas</Link> antes de finalizar de novo.
          </p>
        ) : null}
        {erro ? <p role="alert" className="text-sm font-medium text-red-700">{erro}</p> : null}
        <Botao className="min-h-14 w-full text-lg outline-none focus-visible:ring-2 focus-visible:ring-marca focus-visible:ring-offset-2 focus-visible:ring-offset-fundo" disabled={enviando || !conferida || linhas.length === 0} onClick={() => void aoFinalizar()}>
          {enviando ? "Finalizando…" : "Finalizar venda"}
        </Botao>
      </div>
    </div>
  );
}

/** Tira tudo de uma vez, com volta: um toque errado não custa a venda. */
export function LimparVenda({ className }: { className?: string }) {
  const { itens, cliente, enviando, esvaziar, restaurar } = useVenda();
  if (itens.length === 0 && cliente === null) return null;
  return (
    <button
      type="button"
      disabled={enviando}
      onClick={() => {
        esvaziar();
        toast("Venda descartada", { action: { label: "Desfazer", onClick: () => restaurar({ itens, cliente }) } });
      }}
      className={cn("min-h-11 rounded-lg px-3 text-sm font-medium text-neutral-700 outline-none hover:bg-neutral-100 active:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-marca", className)}
    >
      Descartar venda
    </button>
  );
}
