"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { ALTURA_TELA, AbasProdutos, BuscaProdutos, MOLDURA_TABELA } from "@/components/lista-produtos";
import { TabelaIncompletos } from "@/components/tabela-incompletos";
import { useIncompletos } from "@/hooks/use-incompletos";
import { acharAba, montarAbas, produtosDaAba } from "@/lib/categorias";
import { trocarParametros } from "@/lib/parametros-url";
import { filtrarProdutos } from "@/lib/produtos-tabela";
import { useAuthStore } from "@/store/auth-store";

function ListaIncompletos() {
  const params = useSearchParams();
  const { incompletos, categorias, isLoading, isError } = useIncompletos();
  // Busca e filtro de "O que falta" ficam na URL: depois de completar um produto a pessoa volta ao mesmo ponto.
  const [q, setQ] = useState(params.get("q") ?? "");

  const abas = useMemo(() => montarAbas(categorias ?? []), [categorias]);
  const aba = acharAba(abas, params.get("tipo"));
  const filtrados = useMemo(() => filtrarProdutos(incompletos ?? [], { q, abaixoMinimo: false }), [incompletos, q]);
  const daAba = useMemo(() => produtosDaAba(filtrados, aba), [filtrados, aba]);
  const tudoPreenchido = incompletos !== undefined && produtosDaAba(incompletos, aba).length === 0;

  return (
    <div className={ALTURA_TELA}>
      <h1 className="shrink-0 text-2xl font-bold">Cadastros incompletos</h1>
      <div className="flex shrink-0">
        <BuscaProdutos valor={q} onMudar={(v) => { setQ(v); trocarParametros({ q: v.trim() || null }); }} />
      </div>
      <div className="flex shrink-0">
        <AbasProdutos abas={abas} aba={aba} produtos={filtrados} onEscolher={(a) => trocarParametros({ tipo: a?.id ?? null, falta: null })} />
      </div>

      {isLoading ? <p className="text-neutral-500">Carregando…</p> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar os produtos.</p> : null}
      {incompletos ? (
        <div className={MOLDURA_TABELA}>
          {tudoPreenchido ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <CircleCheck aria-hidden className="size-8 text-emerald-600" />
              <p className="text-lg font-semibold">{aba ? `Tudo preenchido em ${aba.rotulo}` : "Todos os cadastros estão preenchidos"}</p>
            </div>
          ) : (
            <TabelaIncompletos
              key={aba?.id ?? "todos"}
              produtos={daAba}
              categorias={aba?.categorias ?? null}
              consulta={params.toString()}
              faltas={params.getAll("falta")}
              aoFiltrarFaltas={(falta) => trocarParametros({ falta })}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function IncompletosPage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  if (!dono) return <p className="py-8 text-center text-neutral-500">Apenas o dono completa os cadastros de produtos.</p>;
  return <Suspense fallback={<p className="text-neutral-500">Carregando…</p>}><ListaIncompletos /></Suspense>;
}
