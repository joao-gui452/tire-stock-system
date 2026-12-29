"use client";

import { Suspense, useEffect } from "react";
import Link from "@/components/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { ProdutoForm } from "@/components/produto-form";
import { Cartao } from "@/components/ui";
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
    <div className="mx-auto max-w-3xl space-y-3">
      <Link href={`/produtos${tipo ? `?tipo=${tipo}` : ""}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900"><ArrowLeft aria-hidden className="size-4" /> Produtos</Link>
      <h1 className="text-xl font-bold">Novo produto</h1>
      <Cartao className="shadow-none"><ProdutoForm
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
      /></Cartao>
    </div>
  );
}

export default function NovoProdutoPage() {
  return <Suspense fallback={<p className="text-neutral-500">Carregando…</p>}><NovoProduto /></Suspense>;
}
