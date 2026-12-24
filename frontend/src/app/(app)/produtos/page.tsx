"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pencil, Plus, Search } from "lucide-react";
import type { Categoria } from "@borracharia/shared";
import { CategoriaFolha } from "@/components/categoria-folha";
import { TabelaProdutos } from "@/components/tabela-produtos";
import { Botao, Input } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { useProdutos } from "@/hooks/use-produtos";
import { acharAba, montarAbas, type Aba } from "@/lib/categorias";
import { filtrarProdutos } from "@/lib/produtos-tabela";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

/**
 * Altura = tela menos o espaçamento do AppShell (celular: 1rem em cima e 5.75rem embaixo, onde fica a
 * navegação, mais a área segura; desktop: 2rem + 2rem). Assim só a tabela rola. O mínimo cobre o
 * celular deitado: aí a página rola em vez de espremer a tabela.
 */
const ALTURA_TELA = "flex h-[calc(100dvh-6.75rem-env(safe-area-inset-bottom))] min-h-[28rem] flex-col gap-3 md:h-[calc(100dvh-4rem)]";

/** Troca parâmetros da URL sem navegar (o Next mantém `useSearchParams` em dia). */
function trocarParametro(nome: string, valor: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (valor === null) params.delete(nome); else params.set(nome, valor);
  const q = params.toString();
  window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
}

function ListaProdutos() {
  const params = useSearchParams();
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const produtos = useProdutos();
  const categorias = useCategorias();
  const [q, setQ] = useState("");
  const [folha, setFolha] = useState<{ aberta: boolean; editar: Aba | null }>({ aberta: false, editar: null });

  const abaixoMinimo = params.get("abaixoMinimo") === "1";
  const abas = useMemo(() => montarAbas(categorias.data ?? []), [categorias.data]);
  const aba = acharAba(abas, params.get("tipo"));
  const consulta = params.size > 0 ? `?${params.toString()}` : "";

  const filtrados = useMemo(() => filtrarProdutos(produtos.data ?? [], { q, abaixoMinimo }), [produtos.data, q, abaixoMinimo]);
  const daAba = useMemo(() => (aba ? filtrados.filter((p) => aba.categorias.some((c) => c.id === p.categoriaId)) : filtrados), [filtrados, aba]);
  // Sem nenhum produto mesmo sem filtros: convida a cadastrar em vez de mostrar uma tabela vazia.
  const semProdutos = produtos.data !== undefined && !produtos.data.some((p) => !aba || aba.categorias.some((c) => c.id === p.categoriaId));
  const hrefNovo = `/produtos/novo${aba ? `?tipo=${aba.id}` : ""}`;
  const contar = (a: Aba) => filtrados.filter((p) => a.categorias.some((c) => c.id === p.categoriaId)).length;

  return (
    <div className={ALTURA_TELA}>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Produtos</h1>
        {ehDono ? <Link href={hrefNovo} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-marca px-4 font-semibold text-white active:bg-marca-escuro"><Plus className="size-5" /> Novo produto</Link> : null}
      </div>

      <div className="flex shrink-0 gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
          <Input className="pl-10" type="search" aria-label="Buscar por nome ou código" placeholder="Nome ou código" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Botao variante={abaixoMinimo ? "primario" : "secundario"} className="shrink-0 px-3 text-sm" aria-pressed={abaixoMinimo} onClick={() => trocarParametro("abaixoMinimo", abaixoMinimo ? null : "1")}>Abaixo do mínimo</Botao>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div role="group" aria-label="Tipo de produto" className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
          <BotaoAba rotulo="Todos" total={filtrados.length} ativa={!aba} onEscolher={() => trocarParametro("tipo", null)} />
          {abas.map((a) => (
            <BotaoAba
              key={a.id}
              rotulo={a.rotulo}
              total={contar(a)}
              ativa={a === aba}
              onEscolher={() => trocarParametro("tipo", a.id)}
              onEditar={ehDono ? () => setFolha({ aberta: true, editar: a }) : undefined}
            />
          ))}
        </div>
        {ehDono ? (
          <button type="button" onClick={() => setFolha({ aberta: true, editar: null })} className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-dashed border-marca px-3 text-sm font-semibold text-marca active:bg-marca-claro">
            <Plus className="size-4" /> Categoria
          </button>
        ) : null}
      </div>

      {produtos.isLoading || categorias.isLoading ? <p className="text-neutral-500">Carregando…</p> : null}
      {produtos.isError || categorias.isError ? <p className="text-red-600">Não foi possível carregar os produtos.</p> : null}
      {produtos.data && categorias.data ? (
        <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
          {semProdutos
            ? <ConviteCadastro aba={aba} hrefNovo={ehDono ? hrefNovo : null} />
            : <TabelaProdutos key={aba?.id ?? "todos"} produtos={daAba} categorias={aba?.categorias ?? null} ehDono={ehDono} consulta={consulta} />}
        </div>
      ) : null}

      {ehDono ? (
        <CategoriaFolha
          aberta={folha.aberta}
          categorias={folha.editar?.categorias ?? null}
          grupos={[...new Set((categorias.data ?? []).flatMap((c) => c.grupo ?? []))]}
          onFechar={() => setFolha((f) => ({ ...f, aberta: false }))}
          onSalva={(c: Categoria) => {
            setFolha((f) => ({ ...f, aberta: false }));
            trocarParametro("tipo", c.id);
          }}
        />
      ) : null}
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
        {rotulo} <span className={cn("text-xs font-medium", ativa ? "text-white/80" : "text-neutral-500")}>{total}</span>
      </button>
      {ativa && onEditar ? (
        <button type="button" onClick={onEditar} aria-label={`Editar categoria ${rotulo}`} title="Editar categoria" className="flex min-h-11 min-w-11 items-center justify-center rounded-r-xl border-l border-white/30 active:bg-marca-escuro">
          <Pencil className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

function ConviteCadastro({ aba, hrefNovo }: { aba: Aba | null; hrefNovo: string | null }) {
  const colunas = [...new Set((aba?.categorias ?? []).flatMap((c) => c.atributos.filter((a) => a.ativo).map((a) => a.rotulo)))];
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center">
      <p className="text-lg font-semibold">{aba ? `Nenhum produto em ${aba.rotulo} ainda` : "Nenhum produto cadastrado ainda"}</p>
      {colunas.length > 0 ? <p className="text-sm text-neutral-500">Colunas desta categoria: {colunas.join(", ")}</p> : null}
      {hrefNovo ? <Link href={hrefNovo} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-marca px-4 font-semibold text-white active:bg-marca-escuro"><Plus className="size-5" /> Cadastrar o primeiro produto</Link> : null}
    </div>
  );
}

export default function ProdutosPage() {
  return <Suspense fallback={<p className="text-neutral-500">Carregando…</p>}><ListaProdutos /></Suspense>;
}
