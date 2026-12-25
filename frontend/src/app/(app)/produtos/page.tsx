"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import type { Categoria } from "@borracharia/shared";
import { CategoriaFolha } from "@/components/categoria-folha";
import { ALTURA_TELA, AbasProdutos, BuscaProdutos, MOLDURA_TABELA } from "@/components/lista-produtos";
import { TabelaProdutos } from "@/components/tabela-produtos";
import { Botao } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { useProdutos } from "@/hooks/use-produtos";
import { acharAba, montarAbas, produtosDaAba, type Aba } from "@/lib/categorias";
import { trocarParametros } from "@/lib/parametros-url";
import { filtrarProdutos } from "@/lib/produtos-tabela";
import { useAuthStore } from "@/store/auth-store";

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
  const daAba = useMemo(() => produtosDaAba(filtrados, aba), [filtrados, aba]);
  // Sem nenhum produto mesmo sem filtros: convida a cadastrar em vez de mostrar uma tabela vazia.
  const semProdutos = produtos.data !== undefined && produtosDaAba(produtos.data, aba).length === 0;
  const hrefNovo = `/produtos/novo${aba ? `?tipo=${aba.id}` : ""}`;

  return (
    <div className={ALTURA_TELA}>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Produtos</h1>
        {ehDono ? <Link href={hrefNovo} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-marca px-4 font-semibold text-white active:bg-marca-escuro"><Plus className="size-5" /> Novo produto</Link> : null}
      </div>

      <div className="flex shrink-0 gap-2">
        <BuscaProdutos valor={q} onMudar={setQ} />
        <Botao variante={abaixoMinimo ? "primario" : "secundario"} className="shrink-0 px-3 text-sm" aria-pressed={abaixoMinimo} onClick={() => trocarParametros({ abaixoMinimo: abaixoMinimo ? null : "1" })}>Abaixo do mínimo</Botao>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <AbasProdutos
          abas={abas}
          aba={aba}
          produtos={filtrados}
          onEscolher={(a) => trocarParametros({ tipo: a?.id ?? null })}
          onEditar={ehDono ? (a) => setFolha({ aberta: true, editar: a }) : undefined}
        />
        {ehDono ? (
          <button type="button" onClick={() => setFolha({ aberta: true, editar: null })} className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-dashed border-marca px-3 text-sm font-semibold text-marca active:bg-marca-claro">
            <Plus className="size-4" /> Categoria
          </button>
        ) : null}
      </div>

      {produtos.isLoading || categorias.isLoading ? <p className="text-neutral-500">Carregando…</p> : null}
      {produtos.isError || categorias.isError ? <p className="text-red-600">Não foi possível carregar os produtos.</p> : null}
      {produtos.data && categorias.data ? (
        <div className={MOLDURA_TABELA}>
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
            trocarParametros({ tipo: c.id });
          }}
        />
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
