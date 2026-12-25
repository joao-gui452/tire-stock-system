"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { cancelarVendaSchema, type CancelarVenda } from "@borracharia/shared";
import { Botao, Campo, Cartao, Folha, Selo, Textarea } from "@/components/ui";
import { useCancelarVenda, useVenda } from "@/hooks/use-vendas";
import { mensagemDeErro } from "@/lib/api-client";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";
import { rotuloVariacao, variacaoPreco } from "@/lib/venda-calculos";
import { useAuthStore } from "@/store/auth-store";

export default function VendaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { data: venda, isLoading, isError } = useVenda(id);
  const cancelar = useCancelarVenda(id);
  const [cancelando, setCancelando] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CancelarVenda>({
    resolver: zodResolver(cancelarVendaSchema),
    defaultValues: { motivo: "" },
  });

  if (isLoading) return <p className="text-neutral-500">Carregando…</p>;
  if (isError || !venda) return <p className="text-red-600">Venda não encontrada.</p>;

  async function confirmarCancelamento(dados: CancelarVenda) {
    try {
      await cancelar.mutateAsync(dados);
      toast.success("Venda cancelada e estoque devolvido");
      reset();
      setCancelando(false);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  const cancelada = venda.status === "CANCELADA";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Botao variante="fantasma" className="px-3" onClick={() => router.push("/vendas")} aria-label="Voltar"><ArrowLeft className="size-5" /></Botao>
        <h1 className="text-2xl font-bold">Venda #{venda.numero}</h1>
        {cancelada ? <Selo tom="perigo">Cancelada</Selo> : <Selo tom="ok">Concluída</Selo>}
      </div>

      <Cartao className="space-y-1 text-sm">
        <p>{formatarDataHora(venda.criadoEm)}{venda.usuarioNome ? ` · por ${venda.usuarioNome}` : ""}</p>
        {venda.clienteNome ? (
          <p>Cliente: {venda.clienteId ? <Link href={`/clientes/${venda.clienteId}`} className="font-bold text-marca underline">{venda.clienteNome}</Link> : <b>{venda.clienteNome}</b>}</p>
        ) : null}
        {cancelada ? (
          <p className="text-red-700">
            Cancelada{venda.canceladaEm ? ` em ${formatarDataHora(venda.canceladaEm)}` : ""}. Motivo: {venda.motivoCancelamento ?? "—"}
          </p>
        ) : null}
      </Cartao>

      <ul className="grid gap-2 md:grid-cols-2">
        {venda.itens.map((i) => {
          const variacao = variacaoPreco(i.precoTabela, i.precoCobrado);
          const diferente = variacao === null ? i.motivoPreco !== null : Math.abs(variacao) > 0.00001;
          return (
            <li key={i.produtoId}>
              <Cartao className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{i.produtoNome}</p>
                  <p className="shrink-0 font-bold">{formatarMoeda(i.precoCobrado * i.quantidade)}</p>
                </div>
                <p className="text-sm text-neutral-600">{i.quantidade} × {formatarMoeda(i.precoCobrado)} <span className="text-neutral-400">(tabela {formatarMoeda(i.precoTabela)})</span></p>
                {diferente ? (
                  <div className="rounded-xl bg-amber-50 p-2 text-sm text-amber-900">
                    {variacao !== null ? <p className="font-semibold">{rotuloVariacao(variacao)}</p> : null}
                    <p>Motivo: {i.motivoPreco ?? "—"}</p>
                  </div>
                ) : null}
                {!ehDono ? null : i.custo === null ? <Selo tom="alerta">Sem custo na época</Selo> : <p className="text-xs text-neutral-500">Custo {formatarMoeda(i.custo)} por unidade</p>}
              </Cartao>
            </li>
          );
        })}
      </ul>

      <Cartao className="flex items-end justify-between">
        <div>
          <p className="text-xs text-neutral-500">Total</p>
          <p className="text-3xl font-extrabold">{formatarMoeda(venda.total)}</p>
        </div>
        {ehDono ? <div className="text-right text-sm">
          <p className="text-neutral-500">Lucro</p>
          <p className="font-bold text-emerald-700">{formatarMoeda(venda.lucro)}</p>
          {venda.itensSemCusto > 0 ? <p className="text-xs text-amber-700">{venda.itensSemCusto} item(ns) sem custo: lucro subestimado</p> : null}
        </div> : null}
      </Cartao>

      {ehDono && !cancelada ? <Botao variante="perigo" className="w-full" onClick={() => setCancelando(true)}>Cancelar venda</Botao> : null}

      <Folha aberta={cancelando} titulo={`Cancelar venda #${venda.numero}`} onFechar={() => setCancelando(false)}>
        <form onSubmit={handleSubmit(confirmarCancelamento)} className="space-y-4">
          <p className="text-sm text-neutral-600">Os produtos voltam para o estoque e a venda fica registrada como cancelada. Isso não pode ser desfeito.</p>
          <Campo rotulo="Motivo do cancelamento" erro={errors.motivo?.message} dica="Obrigatório.">
            <Textarea {...register("motivo")} />
          </Campo>
          <Botao type="submit" variante="perigo" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Cancelando…" : "Confirmar cancelamento"}</Botao>
        </form>
      </Folha>
    </div>
  );
}
