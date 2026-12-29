"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronUp } from "lucide-react";
import { Carregando, Folha, useSurgir } from "@/components/ui";
import { CatalogoVenda } from "@/components/venda/catalogo";
import { LimparVenda, VendaAtual } from "@/components/venda/venda-atual";
import { useCategorias } from "@/hooks/use-categorias";
import { useProdutos } from "@/hooks/use-produtos";
import { cn, formatarMoeda } from "@/lib/utils";
import { resumirCarrinho } from "@/lib/venda-calculos";
import { conferirItens, temProblema } from "@/lib/venda-itens";
import { useVenda } from "@/store/venda-store";

export default function NovaVendaPage() {
  return <Suspense fallback={<Carregando linhas={6} />}><NovaVenda /></Suspense>;
}

/** Computador: catálogo de um lado, venda do outro. Celular e telas médias: catálogo e uma barra que abre a venda. */
function NovaVenda() {
  const produtos = useProdutos();
  const categorias = useCategorias();
  const itens = useVenda((s) => s.itens);
  const registrada = useVenda((s) => s.registrada);
  const [aberta, setAberta] = useState(false);
  const surgir = useSurgir(produtos.isLoading || categorias.isLoading);

  const catalogo = useMemo(() => (produtos.data ? new Map(produtos.data.map((p) => [p.id, p])) : null), [produtos.data]);
  const conferidas = useMemo(() => conferirItens(itens, catalogo), [itens, catalogo]);
  // Venda registrada: o estoque novo já desconta estes itens e os acusaria de faltar enquanto a tela sai.
  const antesDeRegistrar = useRef(conferidas);
  if (!registrada) antesDeRegistrar.current = conferidas;
  const linhas = antesDeRegistrar.current;
  useEffect(() => () => useVenda.getState().encerrar(), []);
  const conferida = catalogo !== null;
  const unidades = itens.reduce((n, i) => n + (i.quantidade ?? 0), 0);
  const quantos = unidades === 1 ? "1 item" : `${unidades} itens`;
  const incompletos = linhas.filter(temProblema).length;

  return (
    // Computador: altura da tela menos o espaçamento do AppShell, e só as listas rolam. Celular: a página rola.
    <div data-tela-larga className="md:flex md:h-[calc(100dvh-4rem)] md:min-h-[28rem] md:gap-3">
      <section aria-label="Catálogo" className={cn("flex min-w-0 flex-1 flex-col gap-3", itens.length > 0 && "pb-20 md:pb-0", surgir)}>
        {produtos.data && categorias.data ? <CatalogoVenda produtos={produtos.data} categorias={categorias.data} />
          : produtos.isError || categorias.isError ? <p className="text-red-600">Não foi possível carregar os produtos.</p>
          : <Carregando linhas={6} />}

        {itens.length > 0 ? (
          <button
            type="button"
            onClick={() => setAberta(true)}
            className="max-md:barra-fixa fixed inset-x-0 bottom-[calc(4.5rem+1px+env(safe-area-inset-bottom))] z-20 flex min-h-16 items-center gap-3 border-t border-neutral-300 bg-white px-4 py-2 text-left shadow-[0_-4px_16px_rgb(var(--cor-veu)/0.12)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca active:bg-neutral-100 md:static md:shrink-0 md:rounded-xl md:border md:shadow-none xl:hidden"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-neutral-600">{quantos}{conferida && incompletos > 0 ? <span className="font-medium text-amber-800">. Falta completar {incompletos}</span> : null}</span>
              <span className="block text-xl font-bold leading-tight tabular-nums">{formatarMoeda(resumirCarrinho(linhas).total)}</span>
            </span>
            <span className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-marca px-4 font-semibold text-white">Ver venda <ChevronUp aria-hidden className="size-4" /></span>
          </button>
        ) : null}
      </section>

      <section aria-labelledby="venda-atual" className="hidden w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white min-[1400px]:w-96 xl:flex">
        <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 pl-3 pr-1">
          <h2 id="venda-atual" className="font-semibold">Venda {unidades > 0 ? <span className="font-normal tabular-nums text-neutral-500">{quantos}</span> : null}</h2>
          <LimparVenda />
        </div>
        <VendaAtual linhas={linhas} conferida={conferida} />
      </section>

      <Folha aberta={aberta} titulo={unidades > 0 ? `Venda, ${quantos}` : "Venda"} onFechar={() => setAberta(false)}>
        <VendaAtual linhas={linhas} conferida={conferida} naFolha />
        <LimparVenda className="mx-auto mt-2 block" />
      </Folha>
    </div>
  );
}
