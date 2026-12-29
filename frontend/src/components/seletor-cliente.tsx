"use client";

import { useState } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import type { Cliente, ClienteResumo } from "@borracharia/shared";
import { Botao, Folha, Input } from "@/components/ui";
import { ClienteForm } from "@/components/cliente-form";
import { useClientes, useCriarCliente } from "@/hooks/use-clientes";
import { mensagemDeErro } from "@/lib/api-client";

const MAX_RESULTADOS = 6;

export type ClienteEscolhido = Pick<Cliente, "id" | "nome">;

/** Cliente opcional da venda: busca por nome/telefone e criação rápida (nome + telefone) sem sair da tela. */
export function SeletorCliente({ valor, onChange }: { valor: ClienteEscolhido | null; onChange: (c: ClienteEscolhido | null) => void }) {
  const [busca, setBusca] = useState("");
  const [criando, setCriando] = useState(false);
  const termo = busca.trim();
  const { data, isFetching } = useClientes({ q: termo }, termo !== "" && valor === null);
  const criar = useCriarCliente();
  const resultados: ClienteResumo[] = (data ?? []).slice(0, MAX_RESULTADOS);

  if (valor) {
    return (
      <div className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-marca/40 bg-marca-claro px-3">
        <span className="min-w-0 truncate font-semibold text-marca-escuro">{valor.nome}</span>
        <Botao variante="fantasma" className="-mr-2 min-h-11 px-3" onClick={() => onChange(null)} aria-label="Remover cliente"><X className="size-5" /></Botao>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
          <Input className="pl-9" type="search" aria-label="Buscar cliente por nome ou telefone (opcional)" placeholder="Cliente (opcional)" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
        </div>
        <Botao variante="secundario" className="shrink-0 gap-1.5 px-2.5 text-sm" onClick={() => setCriando(true)} aria-label="Novo cliente"><UserPlus aria-hidden className="size-5" /> Novo</Botao>
      </div>
      {termo !== "" ? (
        <ul className="grid max-h-44 gap-1 overflow-y-auto">
          {resultados.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => { onChange({ id: c.id, nome: c.nome }); setBusca(""); }} className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-left active:bg-neutral-100">
                <span className="truncate font-medium">{c.nome}</span>
                <span className="shrink-0 text-xs text-neutral-500">{c.telefone ?? ""}</span>
              </button>
            </li>
          ))}
          {!isFetching && resultados.length === 0 ? <li className="px-1 text-sm text-neutral-500">Nenhum cliente encontrado.</li> : null}
        </ul>
      ) : null}
      <Folha aberta={criando} titulo="Novo cliente" onFechar={() => setCriando(false)}>
        <ClienteForm
          exigirMotivo={false}
          rotuloEnvio="Cadastrar e usar na venda"
          inicial={termo ? { nome: termo } : {}}
          onEnviar={async ({ dados }) => {
            try {
              const novo = await criar.mutateAsync(dados);
              toast.success(`${novo.nome} cadastrado`);
              onChange({ id: novo.id, nome: novo.nome });
              setCriando(false);
              setBusca("");
            } catch (e) {
              toast.error(mensagemDeErro(e));
            }
          }}
        />
      </Folha>
    </div>
  );
}
