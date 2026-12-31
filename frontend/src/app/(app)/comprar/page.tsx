"use client";

import { ClipboardCopy, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import type { Categoria, SugestaoCompra } from "@borracharia/shared";
import { resumoDoProduto } from "@/components/produtos/cartao";
import { Botao, Cartao, Selo } from "@/components/ui";
import { useComprar } from "@/hooks/use-analises";
import { useCategorias } from "@/hooks/use-categorias";
import { montarListaCompras } from "@/lib/lista-compras";
import { formatarMoeda } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const POUCO_HISTORICO_DIAS = 30;

/** "Pneu remold: 175/70 R13": diz o que comprar mesmo quando o nome não diz. */
function descricao(s: SugestaoCompra, categoria: Categoria | undefined): string {
  const resumo = resumoDoProduto(s, categoria);
  return resumo === s.categoria ? s.categoria : `${s.categoria}: ${resumo}`;
}

function CartaoSugestao({ s, categoria }: { s: SugestaoCompra; categoria: Categoria | undefined }) {
  return (
    <Cartao className={s.urgencia === "CRITICO" ? "border-red-300" : "border-amber-300"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{s.nome}</p>
          <p className="text-sm text-neutral-600">{descricao(s, categoria)}</p>
          <p className="text-xs text-neutral-500">
            {s.fornecedorNome ? `${s.fornecedorNome} · leva ${s.prazoDias} dia(s)` : `Sem fornecedor · prazo padrão ${s.prazoDias} dia(s)`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-neutral-500">Comprar</p>
          <p className="text-2xl font-extrabold leading-none">{s.quantidadeSugerida}</p>
        </div>
      </div>
      <p className="mt-2 text-sm text-neutral-700">{s.motivo}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Selo tom={s.saldo <= 0 ? "perigo" : "neutro"}>Estoque {s.saldo}</Selo>
        {s.lucroPotencial !== null ? <Selo tom="ok">Lucro potencial {formatarMoeda(s.lucroPotencial)}</Selo> : <Selo tom="alerta">Sem custo/preço</Selo>}
      </div>
    </Cartao>
  );
}

function Secao({ titulo, tom, itens, porId }: { titulo: string; tom: "perigo" | "alerta"; itens: SugestaoCompra[]; porId: ReadonlyMap<string, Categoria> }) {
  if (itens.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        {titulo} <Selo tom={tom}>{itens.length}</Selo>
      </h2>
      <div className="grid gap-2 md:grid-cols-2">{itens.map((s) => <CartaoSugestao key={s.produtoId} s={s} categoria={porId.get(s.categoriaId)} />)}</div>
    </section>
  );
}

export default function ComprarPage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { data, isLoading, isError } = useComprar(dono);
  const categorias = useCategorias();
  const porId = new Map((categorias.data ?? []).map((c) => [c.id, c]));

  if (!dono) return <p className="py-8 text-center text-neutral-500">Apenas o dono vê as sugestões de compra.</p>;

  async function copiar() {
    const texto = montarListaCompras(data?.itens ?? []);
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Lista copiada");
    } catch {
      toast.error("Não foi possível copiar. Selecione e copie manualmente.");
    }
  }

  const criticos = data?.itens.filter((i) => i.urgencia === "CRITICO") ?? [];
  const atencao = data?.itens.filter((i) => i.urgencia === "ATENCAO") ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">O que comprar</h1>
        <Botao onClick={copiar} disabled={!data || data.itens.length === 0}><ClipboardCopy className="size-5" /> Copiar lista</Botao>
      </div>

      {isLoading ? <p className="text-neutral-500">Calculando…</p> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar as sugestões.</p> : null}

      {data && data.diasHistorico < POUCO_HISTORICO_DIAS ? (
        <Cartao className="border-amber-300 bg-amber-50 text-sm text-amber-900">
          Só há {data.diasHistorico} dia(s) de histórico de vendas: as sugestões melhoram conforme o sistema registra mais vendas.
        </Cartao>
      ) : null}

      {data && data.itens.length === 0 ? (
        <Cartao className="flex flex-col items-center gap-2 py-8 text-center text-neutral-600">
          <PackageCheck className="size-10 text-emerald-600" />
          <p className="font-semibold">Nada precisa ser comprado agora.</p>
        </Cartao>
      ) : null}

      <Secao titulo="Crítico" tom="perigo" itens={criticos} porId={porId} />
      <Secao titulo="Atenção" tom="alerta" itens={atencao} porId={porId} />

      {data ? <p className="text-xs text-neutral-500">Cobre o prazo do fornecedor + {data.folgaDias} dias de folga, com base no ritmo de vendas dos últimos 30/60/90 dias.</p> : null}
    </div>
  );
}
