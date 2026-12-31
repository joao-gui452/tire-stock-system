"use client";

import { use, useState } from "react";
import Link from "@/components/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, Combine } from "lucide-react";
import { toast } from "sonner";
import type { ProdutoPatch, TipoMovimento } from "@borracharia/shared";
import { AvisoJuntado, CadastrosRecebidos } from "@/components/juntar/avisos";
import { MovimentoFolha } from "@/components/movimento-folha";
import { SeloEstoque } from "@/components/produtos/colunas";
import { ProdutoForm } from "@/components/produto-form";
import { Botao, Carregando, Cartao } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { useJuncao } from "@/hooks/use-juncao";
import { useAtualizarProduto, useMovimentos, useProduto } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { voltaDoProduto } from "@/lib/cadastros-incompletos";
import { atributosParaExibir } from "@/lib/produto-atributos";
import { TEXTO_NAO_SE_APLICA } from "@/lib/tabela-planilha";
import { cn, formatarDataHora, formatarMoeda, formatarPercentual } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const ROTULO_MOVIMENTO: Record<TipoMovimento, string> = { COMPRA: "Compra", VENDA: "Venda", AJUSTE: "Ajuste", PERDA: "Perda", INVENTARIO: "Inventário" };

export default function ProdutoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const volta = voltaDoProduto(useSearchParams().toString());
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { data: produto, isLoading, isError } = useProduto(id);
  const { data: categorias } = useCategorias();
  const { data: movimentos } = useMovimentos(id);
  const { data: juncao } = useJuncao(id);
  const atualizar = useAtualizarProduto(id);
  const [movendo, setMovendo] = useState(false);
  const [editando, setEditando] = useState(volta.completando);

  if (isLoading) return <Carregando linhas={4} />;
  if (isError || !produto) return <p className="text-red-600">Produto não encontrado.</p>;

  const definicoes = categorias?.find((c) => c.id === produto.categoriaId)?.atributos ?? [];
  const atributos = atributosParaExibir(definicoes, produto.atributos);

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

  const dados: Array<{ rotulo: string; texto: string | null; dispensado?: boolean }> = [
    { rotulo: "Preço", texto: produto.precoTabela === null ? null : formatarMoeda(produto.precoTabela) },
    ...(ehDono ? [
      { rotulo: "Custo", texto: produto.custo === null ? null : formatarMoeda(produto.custo) },
      { rotulo: "Margem", texto: formatarPercentual(produto.margem) },
    ] : []),
    ...(produto.medida ? [{ rotulo: "Medida", texto: produto.medida }] : []),
    ...definicoes.filter((d) => d.ativo).map((d) => ({ rotulo: d.rotulo, texto: atributos.find((a) => a.chave === d.chave)?.texto ?? null, dispensado: produto.atributosNa.includes(d.chave) })),
    ...(produto.veiculo ? [{ rotulo: "Veículo", texto: produto.veiculo }] : []),
  ];

  return (
    <div className="space-y-3">
      <Link href={volta.href} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900"><ArrowLeft aria-hidden className="size-4" /> {volta.rotulo}</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-xl font-bold leading-snug">{produto.nome}</h1>
          <p className="text-sm text-neutral-500">{produto.categoria}{produto.codigo ? `, código ${produto.codigo}` : ""}</p>
        </div>
        {juncao?.destino ? null : <div className="flex w-full gap-2 sm:w-auto">
          {ehDono ? <Botao variante="secundario" className="min-h-11 flex-1 text-sm" onClick={() => setEditando((v) => !v)}>{editando ? "Cancelar" : "Editar"}</Botao> : null}
          <Botao className="min-h-11 flex-1 text-sm" onClick={() => setMovendo(true)}><ArrowLeftRight aria-hidden className="size-4" /> Movimentar</Botao>
        </div>}
      </div>
      {juncao?.destino ? <AvisoJuntado produto={produto} destino={juncao.destino} ehDono={ehDono} /> : null}

      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Cartao className="shadow-none">
          <div className="flex items-center gap-3 border-b border-neutral-200 pb-3">
            <p className="text-3xl font-bold leading-none tabular-nums">{produto.saldo}</p>
            <p className="text-sm text-neutral-600">em estoque<span className="block text-neutral-500">mínimo {produto.estoqueMinimo}</span></p>
            {juncao?.destino ? null : <span className="ml-auto"><SeloEstoque p={produto} /></span>}
          </div>
          {ehDono && editando && !juncao?.destino ? <div className="pt-4"><ProdutoForm inicial={produto} onSalvar={salvar} /></div> : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 pt-3 text-sm sm:grid-cols-3">
              {dados.map((d) => (
                <div key={d.rotulo} className="min-w-0">
                  <dt className="truncate text-neutral-500">{d.rotulo}</dt>
                  <dd className={d.texto === null ? "text-neutral-500" : "break-words font-semibold tabular-nums"}>{d.texto ?? (d.dispensado ? TEXTO_NAO_SE_APLICA : "Não informado")}</dd>
                </div>
              ))}
            </dl>
          )}
        </Cartao>

        <Cartao className="shadow-none">
          <h2 className="font-semibold">Histórico de movimentos</h2>
          {movimentos?.length === 0 ? <p className="mt-2 text-sm text-neutral-500">Sem movimentos ainda.</p> : null}
          <ul className="divide-y divide-neutral-200">
            {movimentos?.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-2.5 last:pb-0">
                <div className="min-w-0 text-sm">
                  <p className="break-words"><span className="font-medium">{ROTULO_MOVIMENTO[m.tipo]}</span><span className="text-neutral-600">: {m.motivo}</span></p>
                  <p className="text-xs text-neutral-500">{formatarDataHora(m.criadoEm)}{m.usuarioNome ? `, ${m.usuarioNome}` : ""}{m.origem !== "sistema" ? ` (${m.origem})` : ""}</p>
                </div>
                <span className={cn("font-semibold tabular-nums", m.quantidade > 0 ? "text-emerald-700" : "text-red-700")}>{m.quantidade > 0 ? `+${m.quantidade}` : m.quantidade}</span>
              </li>
            ))}
          </ul>
        </Cartao>
      </div>

      {juncao ? <CadastrosRecebidos recebidos={juncao.recebidos} /> : null}
      {ehDono && produto.ativo ? (
        <Link href={`/produtos/${id}/juntar`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900"><Combine aria-hidden className="size-4" /> Juntar com outro cadastro</Link>
      ) : null}

      <MovimentoFolha produto={produto} aberta={movendo} onFechar={() => setMovendo(false)} />
    </div>
  );
}
