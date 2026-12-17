"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ProdutoForm } from "@/components/produto-form";
import { useCriarProduto } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth-store";

export default function NovoProdutoPage() {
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
        onSalvar={async (dados) => {
          try {
            const p = await criar.mutateAsync(dados);
            toast.success("Produto cadastrado");
            router.replace(`/produtos/${p.id}`);
          } catch (e) {
            toast.error(mensagemDeErro(e));
          }
        }}
      />
    </div>
  );
}
