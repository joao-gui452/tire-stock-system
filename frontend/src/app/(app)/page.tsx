"use client";

import type { ReactNode } from "react";
import Link from "@/components/link";
import { AlertTriangle, BarChart3, ChevronRight, ClipboardList, PackageX, ShoppingBasket } from "lucide-react";
import { useComprar, useResumo } from "@/hooks/use-analises";
import { useIncompletos } from "@/hooks/use-incompletos";
import { useProdutos } from "@/hooks/use-produtos";
import { Carregando, Cartao, Selo, useSurgir } from "@/components/ui";
import { ResumoDoDia } from "@/components/resumo-do-dia";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

/** Cartão inteiro clicável. */
function CartaoLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca">
      <Cartao className="toque h-full active:bg-neutral-100 md:hover:border-marca">{children}</Cartao>
    </Link>
  );
}

/** Some quando não falta nada. Só o dono completa cadastro, então só ele vê. */
function CartaoIncompletos() {
  const { incompletos, isLoading } = useIncompletos();
  const surgir = useSurgir(isLoading);
  const total = incompletos?.length ?? 0;
  // O lugar fica reservado: sem isto o cartão empurraria o resto da tela ao chegar.
  if (isLoading) return <Cartao className="h-[8.125rem] sm:h-[6.875rem]">{null}</Cartao>;
  if (total === 0) return null;
  return (
    <CartaoLink href="/produtos/incompletos">
      <div className={cn("flex items-center justify-between gap-3", surgir)}>
        <div>
          <h2 className="flex items-center gap-1 text-sm text-neutral-500"><ClipboardList aria-hidden className="size-4 text-amber-600" /> Cadastros incompletos</h2>
          <p className="text-3xl font-extrabold">{total}</p>
          <p className="text-sm text-neutral-500">{total === 1 ? "produto com informação faltando" : "produtos com informação faltando"}. Toque para ver e completar.</p>
        </div>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-neutral-500" />
      </div>
    </CartaoLink>
  );
}

export default function InicioPage() {
  const usuario = useAuthStore((s) => s.usuario);
  const dono = usuario?.papel === "DONO";
  const comprar = useComprar(dono);
  const resumo = useResumo({}, dono);
  const baixos = useProdutos({ abaixoMinimo: true });
  const todos = useProdutos();
  const zerados = (baixos.data ?? []).filter((p) => p.saldo <= 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Olá, {usuario?.nome.split(" ")[0]}</h1>

      <div className="grid gap-3 sm:grid-cols-3">
        <CartaoLink href="/produtos"><p className="text-sm text-neutral-500">Produtos ativos</p><p className="text-3xl font-extrabold">{todos.data?.length ?? "…"}</p></CartaoLink>
        <CartaoLink href="/produtos?abaixoMinimo=1"><p className="flex items-center gap-1 text-sm text-neutral-500"><AlertTriangle className="size-4 text-amber-600" /> Abaixo do mínimo</p><p className="text-3xl font-extrabold">{baixos.data?.length ?? "…"}</p></CartaoLink>
        <Cartao><p className="flex items-center gap-1 text-sm text-neutral-500"><PackageX className="size-4 text-red-600" /> Sem estoque</p><p className="text-3xl font-extrabold">{baixos.data ? zerados.length : "…"}</p></Cartao>
      </div>

      {dono ? <CartaoIncompletos /> : null}

      <ResumoDoDia />

      {dono ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <CartaoLink href="/comprar">
            <p className="flex items-center gap-1 text-sm text-neutral-500"><ShoppingBasket className="size-4 text-marca" /> O que comprar</p>
            {comprar.data ? (
              <p className="mt-1 text-lg font-extrabold">
                <span className="text-red-700">{comprar.data.totais.criticos} crítico(s)</span>
                <span className="text-neutral-400"> · </span>
                <span className="text-amber-700">{comprar.data.totais.atencao} em atenção</span>
              </p>
            ) : <p className="mt-1 text-lg font-extrabold">…</p>}
          </CartaoLink>
          <CartaoLink href="/analises">
            <p className="flex items-center gap-1 text-sm text-neutral-500"><BarChart3 className="size-4 text-marca" /> Últimos 30 dias</p>
            {resumo.data ? (
              <p className="mt-1 text-lg font-extrabold">
                {formatarMoeda(resumo.data.faturamento)} <span className="text-sm font-semibold text-emerald-700">lucro {formatarMoeda(resumo.data.lucro)} · {formatarPercentual(resumo.data.margem)}</span>
              </p>
            ) : <p className="mt-1 text-lg font-extrabold">…</p>}
          </CartaoLink>
        </div>
      ) : null}

      <Cartao>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">Itens acabando</h2>
          <Link href="/produtos?abaixoMinimo=1" className="text-sm font-medium text-marca">Ver todos</Link>
        </div>
        {baixos.isLoading ? <Carregando className="min-h-40" /> : null}
        {baixos.data?.length === 0 ? <p className="text-neutral-500">Nenhum item abaixo do mínimo.</p> : null}
        <ul className="divide-y">
          {baixos.data?.slice(0, 8).map((p) => (
            <li key={p.id}>
              <Link href={`/produtos/${p.id}`} className="toque -mx-2 flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 active:bg-neutral-100">
                <span className="font-medium">{p.nome}</span>
                <Selo tom={p.saldo <= 0 ? "perigo" : "alerta"}>{p.saldo} / mín. {p.estoqueMinimo}</Selo>
              </Link>
            </li>
          ))}
        </ul>
      </Cartao>
    </div>
  );
}
