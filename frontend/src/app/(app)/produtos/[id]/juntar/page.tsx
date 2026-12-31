"use client";

import { use } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "@/components/link";
import { EscolherRepetido } from "@/components/juntar/escolher";
import { FormularioJuntar } from "@/components/juntar/formulario";
import { Carregando } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { useJuncao } from "@/hooks/use-juncao";
import { useProduto, useProdutos } from "@/hooks/use-produtos";
import { useAuthStore } from "@/store/auth-store";

export default function JuntarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const com = useSearchParams().get("com");
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  if (!ehDono) return <p className="py-8 text-center text-neutral-500">Só o dono junta cadastros repetidos.</p>;

  const voltar = com ? { href: `/produtos/${id}/juntar`, rotulo: "Escolher outro" } : { href: `/produtos/${id}`, rotulo: "Voltar ao produto" };
  const topo = (
    <div className="shrink-0">
      <Link href={voltar.href} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900"><ArrowLeft aria-hidden className="size-4" /> {voltar.rotulo}</Link>
      <h1 className="text-xl font-bold">Juntar com outro cadastro</h1>
    </div>
  );
  return com && com !== id
    ? <div className="space-y-3">{topo}<Comparar key={com} id={id} com={com} /></div>
    : <div data-tela-larga className="flex flex-col gap-3 md:h-[calc(100dvh-4rem)] md:min-h-[28rem]">{topo}<Escolher id={id} /></div>;
}

const naoDeu = <p className="text-red-600">Não foi possível carregar os produtos.</p>;

function Escolher({ id }: { id: string }) {
  const produto = useProduto(id);
  const produtos = useProdutos();
  const categorias = useCategorias();
  if (produto.isError || produtos.isError || categorias.isError) return naoDeu;
  if (!produto.data || !produtos.data || !categorias.data) return <Carregando linhas={6} />;
  if (!produto.data.ativo) return <p className="text-neutral-600">&quot;{produto.data.nome}&quot; está fora de uso e não pode ser juntado.</p>;
  return <EscolherRepetido produto={produto.data} produtos={produtos.data} categorias={categorias.data} />;
}

function Comparar({ id, com }: { id: string; com: string }) {
  const [a, b, ja, jb] = [useProduto(id), useProduto(com), useJuncao(id), useJuncao(com)];
  if (a.isError || b.isError || ja.isError || jb.isError) return naoDeu;
  if (!a.data || !b.data || !ja.data || !jb.data) return <Carregando linhas={6} />;
  return <FormularioJuntar a={{ produto: a.data, juncao: ja.data }} b={{ produto: b.data, juncao: jb.data }} />;
}
