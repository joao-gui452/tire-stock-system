"use client";

import Link from "next/link";
import { AlertTriangle, BarChart3, PackageX, ShoppingBasket } from "lucide-react";
import { useComprar, useResumo } from "@/hooks/use-analises";
import { useProdutos } from "@/hooks/use-produtos";
import { Cartao, Selo } from "@/components/ui";
import { ResumoDoDia } from "@/components/resumo-do-dia";
import { formatarMoeda, formatarPercentual } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

export default function InicioPage() {
  const usuario = useAuthStore((s) => s.usuario);
  const dono = usuario?.papel === "DONO";
  const comprar = useComprar(dono);
  const resumo = useResumo({}, dono);
  const baixos = useProdutos({ abaixoMinimo: true });
  const todos = useProdutos();
  const zerados = (baixos.data ?? []).filter((p) => p.saldo <= 0);
  const pendentes = (todos.data ?? []).filter((p) => p.pendencias.length > 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Olá, {usuario?.nome.split(" ")[0]}</h1>

      <div className="grid gap-3 sm:grid-cols-3">
        <Cartao><p className="text-sm text-neutral-500">Produtos ativos</p><p className="text-3xl font-extrabold">{todos.data?.length ?? "…"}</p></Cartao>
        <Cartao><p className="flex items-center gap-1 text-sm text-neutral-500"><AlertTriangle className="size-4 text-amber-600" /> Abaixo do mínimo</p><p className="text-3xl font-extrabold">{baixos.data?.length ?? "…"}</p></Cartao>
        <Cartao><p className="flex items-center gap-1 text-sm text-neutral-500"><PackageX className="size-4 text-red-600" /> Sem estoque</p><p className="text-3xl font-extrabold">{baixos.data ? zerados.length : "…"}</p></Cartao>
      </div>

      <ResumoDoDia />

      {dono ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/comprar">
            <Cartao className="h-full active:bg-neutral-50">
              <p className="flex items-center gap-1 text-sm text-neutral-500"><ShoppingBasket className="size-4 text-marca" /> O que comprar</p>
              {comprar.data ? (
                <p className="mt-1 text-lg font-extrabold">
                  <span className="text-red-700">{comprar.data.totais.criticos} crítico(s)</span>
                  <span className="text-neutral-400"> · </span>
                  <span className="text-amber-700">{comprar.data.totais.atencao} em atenção</span>
                </p>
              ) : <p className="mt-1 text-lg font-extrabold">…</p>}
            </Cartao>
          </Link>
          <Link href="/analises">
            <Cartao className="h-full active:bg-neutral-50">
              <p className="flex items-center gap-1 text-sm text-neutral-500"><BarChart3 className="size-4 text-marca" /> Últimos 30 dias</p>
              {resumo.data ? (
                <p className="mt-1 text-lg font-extrabold">
                  {formatarMoeda(resumo.data.faturamento)} <span className="text-sm font-semibold text-emerald-700">lucro {formatarMoeda(resumo.data.lucro)} · {formatarPercentual(resumo.data.margem)}</span>
                </p>
              ) : <p className="mt-1 text-lg font-extrabold">…</p>}
            </Cartao>
          </Link>
        </div>
      ) : null}

      <Cartao>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">Itens acabando</h2>
          <Link href="/produtos?abaixoMinimo=1" className="text-sm font-medium text-marca">Ver todos</Link>
        </div>
        {baixos.isLoading ? <p className="text-neutral-500">Carregando…</p> : null}
        {baixos.data?.length === 0 ? <p className="text-neutral-500">Nenhum item abaixo do mínimo.</p> : null}
        <ul className="divide-y">
          {baixos.data?.slice(0, 8).map((p) => (
            <li key={p.id}>
              <Link href={`/produtos/${p.id}`} className="flex min-h-14 items-center justify-between gap-3">
                <span className="font-medium">{p.nome}</span>
                <Selo tom={p.saldo <= 0 ? "perigo" : "alerta"}>{p.saldo} / mín. {p.estoqueMinimo}</Selo>
              </Link>
            </li>
          ))}
        </ul>
      </Cartao>

      {pendentes.length > 0 ? (
        <Cartao>
          <h2 className="font-bold">Cadastros incompletos</h2>
          <p className="text-sm text-neutral-500">{dono ? `${pendentes.length} produtos sem preço ou custo — a margem só aparece depois de preencher.` : `${pendentes.length} produtos sem preço de tabela. Peça ao dono para preencher.`}</p>
        </Cartao>
      ) : null}
    </div>
  );
}
