"use client";

import { useState, type KeyboardEvent } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import type { Cliente, ClienteResumo } from "@borracharia/shared";
import { Botao, Folha, Input } from "@/components/ui";
import { ClienteForm } from "@/components/cliente-form";
import { useClientes, useCriarCliente } from "@/hooks/use-clientes";
import { mensagemDeErro } from "@/lib/api-client";

const MAX_RESULTADOS = 6;

/** Este campo fica dentro do formulário da venda: Enter na busca não pode finalizar a venda. */
function impedirEnvioComEnter(e: KeyboardEvent<HTMLInputElement>): void {
  if (e.key === "Enter") e.preventDefault();
}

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
        <Botao variante="fantasma" className="min-h-10 px-2" onClick={() => onChange(null)} aria-label="Remover cliente"><X className="size-5" /></Botao>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
        <Input className="pl-10" type="search" placeholder="Buscar cliente (nome ou telefone)" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={impedirEnvioComEnter} autoComplete="off" />
      </div>
      {termo !== "" ? (
        <ul className="grid gap-1">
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
      <Botao variante="secundario" className="w-full" onClick={() => setCriando(true)}><UserPlus className="size-5" /> Novo cliente</Botao>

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
