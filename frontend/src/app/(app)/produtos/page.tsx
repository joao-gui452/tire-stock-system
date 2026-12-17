"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { CATEGORIAS } from "@borracharia/shared";
import { useProdutos } from "@/hooks/use-produtos";
import { Botao, Cartao, Input, Select, Selo } from "@/components/ui";
import { formatarMoeda, formatarPercentual } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import type { Categoria } from "@borracharia/shared";

function ListaProdutos() {
  const params = useSearchParams();
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState<Categoria | "">("");
  const [abaixoMinimo, setAbaixoMinimo] = useState(params.get("abaixoMinimo") === "1");

  const { data, isLoading, isError } = useProdutos({
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(categoria ? { categoria } : {}),
    ...(abaixoMinimo ? { abaixoMinimo: true } : {}),
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Produtos</h1>
        {ehDono ? <Link href="/produtos/novo"><Botao><Plus className="size-5" /> Novo</Botao></Link> : null}
      </div>

      <div className="space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
          <Input className="pl-10" type="search" placeholder="Buscar por nome ou código" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria | "")} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Botao variante={abaixoMinimo ? "primario" : "secundario"} onClick={() => setAbaixoMinimo((v) => !v)} aria-pressed={abaixoMinimo}>Abaixo do mínimo</Botao>
        </div>
      </div>

      {isLoading ? <p className="text-neutral-500">Carregando…</p> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar os produtos.</p> : null}
      {data?.length === 0 ? <p className="py-8 text-center text-neutral-500">Nenhum produto encontrado.</p> : null}

      <ul className="grid gap-2 md:grid-cols-2">
        {data?.map((p) => (
          <li key={p.id}>
            <Link href={`/produtos/${p.id}`}>
              <Cartao className="flex min-h-20 items-center justify-between gap-3 active:bg-neutral-50">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.nome}</p>
                  <p className="text-xs text-neutral-500">{p.categoria}{p.codigo ? ` · ${p.codigo}` : ""}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
                    <span>{formatarMoeda(p.precoTabela)}</span>
                    <span className="text-neutral-400">·</span>
                    <span className="text-neutral-600">margem {formatarPercentual(p.margem)}</span>
                    {p.pendencias.length > 0 ? <Selo tom="alerta">Falta {p.pendencias.map((x) => (x === "CUSTO" ? "custo" : "preço")).join(" e ")}</Selo> : null}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-2xl font-extrabold leading-none">{p.saldo}</p>
                  <div className="mt-1">{p.saldo <= 0 ? <Selo tom="perigo">Zerado</Selo> : p.saldo <= p.estoqueMinimo ? <Selo tom="alerta">Baixo</Selo> : <Selo tom="ok">OK</Selo>}</div>
                </div>
              </Cartao>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProdutosPage() {
  return <Suspense fallback={<p className="text-neutral-500">Carregando…</p>}><ListaProdutos /></Suspense>;
}
