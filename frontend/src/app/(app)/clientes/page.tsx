"use client";

import { useState } from "react";
import Link from "@/components/link";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { DIAS_SUMIDO_PADRAO } from "@borracharia/shared";
import { Botao, Campo, Carregando, Cartao, Folha, Input, Selecao, Selo, useSurgir } from "@/components/ui";
import { ClienteForm } from "@/components/cliente-form";
import { useClientes, useClientesInativos, useCriarCliente } from "@/hooks/use-clientes";
import { mensagemDeErro } from "@/lib/api-client";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";

const OPCOES_DIAS = [30, 60, 90, 180, 365];

function TodosClientes() {
  const [q, setQ] = useState("");
  const { data, isLoading, isError } = useClientes(q.trim() ? { q: q.trim() } : {});
  const surgir = useSurgir(isLoading);
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
        <Input className="pl-10" type="search" placeholder="Buscar por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {isLoading ? <Carregando linhas={5} /> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar os clientes.</p> : null}
      {data?.length === 0 ? <p className="py-8 text-center text-neutral-500">Nenhum cliente encontrado.</p> : null}
      <ul className={cn("grid gap-2 md:grid-cols-2", surgir)}>
        {data?.map((c) => (
          <li key={c.id}>
            <Link href={`/clientes/${c.id}`}>
              <Cartao className="flex min-h-20 items-center justify-between gap-3 toque active:bg-neutral-100">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.nome}</p>
                  <p className="text-xs text-neutral-500">{c.telefone ?? "Sem telefone"}</p>
                  <p className="mt-1 text-xs text-neutral-500">{c.ultimaCompraEm ? `Última compra ${formatarDataHora(c.ultimaCompraEm)}` : "Nunca comprou"}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-extrabold leading-none">{formatarMoeda(c.totalGasto)}</p>
                  <p className="mt-1 text-xs text-neutral-500">{c.qtdCompras} compra(s)</p>
                </div>
              </Cartao>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Sumidos() {
  const [dias, setDias] = useState(DIAS_SUMIDO_PADRAO);
  const { data, isLoading, isError } = useClientesInativos(dias);
  const surgir = useSurgir(isLoading);
  return (
    <div className="space-y-3">
      <Campo rotulo="Sem comprar há mais de">
        <Selecao titulo="Sem comprar há mais de" opcoes={OPCOES_DIAS.map((d) => ({ valor: String(d), rotulo: `${d} dias` }))} valor={String(dias)} onMudar={(d) => setDias(Number(d))} />
      </Campo>
      <p className="text-sm text-neutral-500">Do que mais gastou ao que menos gastou: comece por quem vale mais.</p>
      {isLoading ? <Carregando linhas={5} /> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar a lista.</p> : null}
      {data?.length === 0 ? <p className="py-8 text-center text-neutral-500">Ninguém sumiu nesse período.</p> : null}
      <ul className={cn("grid gap-2 md:grid-cols-2", surgir)}>
        {data?.map((c) => (
          <li key={c.id}>
            <Link href={`/clientes/${c.id}`}>
              <Cartao className="flex min-h-20 items-center justify-between gap-3 toque active:bg-neutral-100">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.nome}</p>
                  <p className="text-xs text-neutral-500">{c.telefone ?? "Sem telefone"}</p>
                  <div className="mt-1"><Selo tom="alerta">{c.diasSemComprar} dias sem comprar</Selo></div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-extrabold leading-none">{formatarMoeda(c.totalGasto)}</p>
                  <p className="mt-1 text-xs text-neutral-500">{c.qtdCompras} compra(s)</p>
                </div>
              </Cartao>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ClientesPage() {
  const [aba, setAba] = useState<"todos" | "sumidos">("todos");
  const [criando, setCriando] = useState(false);
  const criar = useCriarCliente();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Clientes</h1>
        <Botao onClick={() => setCriando(true)}><Plus className="size-5" /> Novo</Botao>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Botao variante={aba === "todos" ? "primario" : "secundario"} onClick={() => setAba("todos")} aria-pressed={aba === "todos"}>Todos</Botao>
        <Botao variante={aba === "sumidos" ? "primario" : "secundario"} onClick={() => setAba("sumidos")} aria-pressed={aba === "sumidos"}>Sumiram</Botao>
      </div>
      {aba === "todos" ? <TodosClientes /> : <Sumidos />}

      <Folha aberta={criando} titulo="Novo cliente" onFechar={() => setCriando(false)}>
        <ClienteForm
          exigirMotivo={false}
          rotuloEnvio="Cadastrar cliente"
          onEnviar={async ({ dados }) => {
            try {
              const novo = await criar.mutateAsync(dados);
              toast.success(`${novo.nome} cadastrado`);
              setCriando(false);
            } catch (e) {
              toast.error(mensagemDeErro(e));
            }
          }}
        />
      </Folha>
    </div>
  );
}
