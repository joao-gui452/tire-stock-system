"use client";

import { use, useState } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { desativarClienteSchema, type DesativarCliente } from "@borracharia/shared";
import { Botao, Campo, Carregando, Cartao, Folha, Selo, Textarea } from "@/components/ui";
import { ClienteForm } from "@/components/cliente-form";
import { useAtualizarCliente, useCliente, useDesativarCliente } from "@/hooks/use-clientes";
import { mensagemDeErro } from "@/lib/api-client";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

export default function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { data: c, isLoading, isError } = useCliente(id);
  const atualizar = useAtualizarCliente(id);
  const desativar = useDesativarCliente(id);
  const [editando, setEditando] = useState(false);
  const [desativando, setDesativando] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<DesativarCliente>({
    resolver: zodResolver(desativarClienteSchema),
    defaultValues: { motivo: "" },
  });

  if (isLoading) return <Carregando linhas={4} />;
  if (isError || !c) return <p className="text-red-600">Cliente não encontrado.</p>;

  async function confirmarDesativacao(dados: DesativarCliente) {
    try {
      await desativar.mutateAsync(dados);
      toast.success("Cliente desativado");
      reset();
      router.push("/clientes");
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Botao variante="fantasma" className="px-3" onClick={() => router.push("/clientes")} aria-label="Voltar"><ArrowLeft className="size-5" /></Botao>
        <h1 className="min-w-0 truncate text-2xl font-bold">{c.nome}</h1>
        {!c.ativo ? <Selo tom="perigo">Inativo</Selo> : null}
      </div>

      <Cartao className="space-y-1 text-sm">
        <p>Telefone: <b>{c.telefone ?? "—"}</b></p>
        {c.observacao ? <p>Obs.: {c.observacao}</p> : null}
        <p className="text-neutral-500">{c.ultimaCompraEm ? `Última compra ${formatarDataHora(c.ultimaCompraEm)} (${c.diasSemComprar ?? 0} dias)` : "Ainda não comprou"}</p>
      </Cartao>

      <div className="grid grid-cols-3 gap-2">
        <Cartao className="p-3"><p className="text-xs text-neutral-500">Total gasto</p><p className="text-lg font-extrabold">{formatarMoeda(c.totalGasto)}</p></Cartao>
        <Cartao className="p-3"><p className="text-xs text-neutral-500">Compras</p><p className="text-lg font-extrabold">{c.qtdCompras}</p></Cartao>
        <Cartao className="p-3"><p className="text-xs text-neutral-500">Ticket médio</p><p className="text-lg font-extrabold">{formatarMoeda(c.ticketMedio)}</p></Cartao>
      </div>

      {c.produtosMaisComprados.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">Mais comprados</h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {c.produtosMaisComprados.map((p) => (
              <li key={p.produtoId}>
                <Cartao className="flex items-center justify-between gap-3 p-3">
                  <p className="min-w-0 truncate font-medium">{p.produtoNome}</p>
                  <p className="shrink-0 text-sm text-neutral-600">{p.quantidade} un · {formatarMoeda(p.total)}</p>
                </Cartao>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-lg font-bold">Histórico de compras</h2>
        {c.compras.length === 0 ? <p className="text-neutral-500">Nenhuma compra registrada.</p> : null}
        <ul className="grid gap-2 md:grid-cols-2">
          {c.compras.map((v) => (
            <li key={v.id}>
              <Link href={`/vendas/${v.id}`}>
                <Cartao className="flex items-center justify-between gap-3 p-3 toque active:bg-neutral-100">
                  <div className="min-w-0">
                    <p className="font-semibold">Venda #{v.numero}</p>
                    <p className="text-xs text-neutral-500">{formatarDataHora(v.criadoEm)} · {v.qtdItens} item(ns)</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-bold">{formatarMoeda(v.total)}</p>
                    {v.status === "CANCELADA" ? <Selo tom="perigo">Cancelada</Selo> : null}
                  </div>
                </Cartao>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {ehDono && c.ativo ? (
        <div className="grid grid-cols-2 gap-2">
          <Botao variante="secundario" onClick={() => setEditando(true)}>Editar</Botao>
          <Botao variante="perigo" onClick={() => setDesativando(true)}>Desativar</Botao>
        </div>
      ) : null}

      <Folha aberta={editando} titulo={`Editar ${c.nome}`} onFechar={() => setEditando(false)}>
        <ClienteForm
          exigirMotivo
          rotuloEnvio="Salvar alterações"
          inicial={{ nome: c.nome, telefone: c.telefone, observacao: c.observacao }}
          onEnviar={async ({ dados, motivo }) => {
            // Só envia o que mudou: a auditoria guarda antes/depois e o motivo.
            const patch: Record<string, unknown> = { motivo };
            if (dados.nome !== c.nome) patch.nome = dados.nome;
            if (dados.telefone !== c.telefone) patch.telefone = dados.telefone;
            if (dados.observacao !== c.observacao) patch.observacao = dados.observacao;
            if (Object.keys(patch).length === 1) {
              toast.info("Nada foi alterado");
              return;
            }
            try {
              await atualizar.mutateAsync(patch as Parameters<typeof atualizar.mutateAsync>[0]);
              toast.success("Cliente atualizado");
              setEditando(false);
            } catch (e) {
              toast.error(mensagemDeErro(e));
            }
          }}
        />
      </Folha>

      <Folha aberta={desativando} titulo={`Desativar ${c.nome}`} onFechar={() => setDesativando(false)}>
        <form onSubmit={handleSubmit(confirmarDesativacao)} className="space-y-4">
          <p className="text-sm text-neutral-600">O histórico de compras é mantido; o cliente deixa de aparecer na escolha de novas vendas.</p>
          <Campo rotulo="Motivo" erro={errors.motivo?.message} dica="Obrigatório."><Textarea {...register("motivo")} /></Campo>
          <Botao type="submit" variante="perigo" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Desativando…" : "Confirmar"}</Botao>
        </form>
      </Folha>
    </div>
  );
}
