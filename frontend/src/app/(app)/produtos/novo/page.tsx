"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ProdutoForm } from "@/components/produto-form";
import { useCriarProduto } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth-store";

function NovoProduto() {
  const tipo = useSearchParams().get("tipo");
  const router = useRouter();
  const papel = useAuthStore((s) => s.usuario?.papel);
  const criar = useCriarProduto();

  useEffect(() => {
    if (papel === "FUNCIONARIO") router.replace("/produtos");
  }, [papel, router]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Novo produto</h1>
      <ProdutoForm
        categoriaInicialId={tipo}
        onSalvar={async (dados) => {
          try {
            const p = await criar.mutateAsync(dados);
            toast.success("Produto cadastrado");
            router.replace(`/produtos/${p.id}?tipo=${p.categoriaId}`);
          } catch (e) {
            toast.error(mensagemDeErro(e));
          }
        }}
      />
    </div>
  );
}

export default function NovoProdutoPage() {
  return <Suspense fallback={<p className="text-neutral-500">Carregando…</p>}><NovoProduto /></Suspense>;
}
