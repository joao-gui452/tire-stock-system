"use client";

import { use, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";
import type { ProdutoPatch } from "@borracharia/shared";
import { MovimentoFolha } from "@/components/movimento-folha";
import { ProdutoForm } from "@/components/produto-form";
import { Botao, Cartao, Selo } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { useAtualizarProduto, useMovimentos, useProduto } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { voltaDoProduto } from "@/lib/cadastros-incompletos";
import { atributosParaExibir } from "@/lib/produto-atributos";
import { formatarDataHora, formatarMoeda, formatarPercentual } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

export default function ProdutoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const volta = voltaDoProduto(useSearchParams().toString());
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { data: produto, isLoading, isError } = useProduto(id);
  const { data: categorias } = useCategorias();
  const { data: movimentos } = useMovimentos(id);
  const atualizar = useAtualizarProduto(id);
  const [movendo, setMovendo] = useState(false);
  const [editando, setEditando] = useState(volta.completando);

  if (isLoading) return <p className="text-neutral-500">Carregando…</p>;
  if (isError || !produto) return <p className="text-red-600">Produto não encontrado.</p>;

  const atributos = atributosParaExibir(categorias?.find((c) => c.id === produto.categoriaId)?.atributos ?? [], produto.atributos);

  async function salvar(patch: ProdutoPatch) {
    try {
      await atualizar.mutateAsync(patch);
      toast.success("Produto atualizado");
      if (volta.completando) router.push(volta.href);
      else setEditando(false);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  return (
    <div className="space-y-4">
      <button onClick={() => router.push(volta.href)} className="flex min-h-10 items-center gap-1 text-sm font-medium text-neutral-600"><ArrowLeft className="size-4" /> {volta.rotulo}</button>

      <Cartao>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">{produto.nome}</h1>
            <p className="text-sm text-neutral-500">{produto.categoria}{produto.codigo ? ` · ${produto.codigo}` : ""}</p>
          </div>
          <div className="text-right"><p className="text-3xl font-extrabold leading-none">{produto.saldo}</p><p className="text-xs text-neutral-500">mín. {produto.estoqueMinimo}</p></div>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
          {ehDono ? <div><dt className="text-neutral-500">Custo</dt><dd className="font-semibold">{formatarMoeda(produto.custo)}</dd></div> : null}
          <div><dt className="text-neutral-500">Preço</dt><dd className="font-semibold">{formatarMoeda(produto.precoTabela)}</dd></div>
          {ehDono ? <div><dt className="text-neutral-500">Margem</dt><dd className="font-semibold">{formatarPercentual(produto.margem)}</dd></div> : null}
        </dl>
        {atributos.length > 0 || produto.medida ? (
          <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-neutral-200 pt-3 text-sm">
            {produto.medida ? <div><dt className="text-neutral-500">Medida</dt><dd className="font-semibold">{produto.medida}</dd></div> : null}
            {atributos.map((a) => <div key={a.chave} className="min-w-0"><dt className="truncate text-neutral-500">{a.rotulo}</dt><dd className="break-words font-semibold">{a.texto}</dd></div>)}
          </dl>
        ) : null}
        {produto.pendencias.length > 0 ? <div className="mt-2"><Selo tom="alerta">Falta {produto.pendencias.map((x) => (x === "CUSTO" ? "custo" : "preço")).join(" e ")}</Selo></div> : null}
        <div className="mt-4 flex gap-2">
          <Botao className="flex-1" onClick={() => setMovendo(true)}><ArrowLeftRight className="size-5" /> Movimentar</Botao>
          {ehDono ? <Botao variante="secundario" className="flex-1" onClick={() => setEditando((v) => !v)}>{editando ? "Cancelar" : "Editar"}</Botao> : null}
        </div>
      </Cartao>

      {ehDono && editando ? <Cartao><ProdutoForm inicial={produto} onSalvar={salvar} /></Cartao> : null}

      <Cartao>
        <h2 className="mb-2 font-bold">Histórico de movimentos</h2>
        {movimentos?.length === 0 ? <p className="text-neutral-500">Sem movimentos ainda.</p> : null}
        <ul className="divide-y">
          {movimentos?.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{m.tipo.charAt(0) + m.tipo.slice(1).toLowerCase()}<span className="font-normal text-neutral-500"> · {m.motivo}</span></p>
                <p className="text-xs text-neutral-500">{formatarDataHora(m.criadoEm)}{m.usuarioNome ? ` · ${m.usuarioNome}` : ""}{m.origem !== "sistema" ? ` · ${m.origem}` : ""}</p>
              </div>
              <span className={m.quantidade > 0 ? "font-bold text-emerald-700" : "font-bold text-red-600"}>{m.quantidade > 0 ? `+${m.quantidade}` : m.quantidade}</span>
            </li>
          ))}
        </ul>
      </Cartao>

      <MovimentoFolha produto={produto} aberta={movendo} onFechar={() => setMovendo(false)} />
    </div>
  );
}
