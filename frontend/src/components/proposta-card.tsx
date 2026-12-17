"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import type { Proposta } from "@borracharia/shared";
import { Botao, Cartao, Selo } from "@/components/ui";
import { useResolverProposta } from "@/hooks/use-assistente";
import { mensagemDeErro } from "@/lib/api-client";
import { ROTULO_PROPOSTA, podeConfirmarProposta, propostaAberta } from "@/lib/assistente-logica";
import { useAuthStore } from "@/store/auth-store";

const TOM = { PENDENTE: "alerta", CONFIRMADA: "ok", RECUSADA: "neutro", EXPIRADA: "neutro" } as const;
const ROTULO_STATUS = { PENDENTE: "Aguardando você", CONFIRMADA: "Confirmada", RECUSADA: "Recusada", EXPIRADA: "Expirada" } as const;

function detalhes(p: Proposta): string[] {
  const d = p.payload;
  switch (d.tipo) {
    case "LANCAR_COMPRA":
      return [`${d.itens.length} item(ns) entram no estoque`, `Motivo: ${d.motivo}`];
    case "AJUSTAR_ESTOQUE":
      return [`${d.quantidade > 0 ? "Entram" : "Saem"} ${Math.abs(d.quantidade)} un.`, `Motivo: ${d.motivo}`];
    case "ALTERAR_PRECO":
      return [`Novo preço de tabela: R$ ${d.precoTabela.toFixed(2).replace(".", ",")}`, `Motivo: ${d.motivo}`];
  }
}

/** Nada acontece sem o toque do usuário: Confirmar e Recusar são os únicos gatilhos. */
export function PropostaCard({ proposta }: { proposta: Proposta }) {
  const papel = useAuthStore((s) => s.usuario?.papel);
  const resolver = useResolverProposta();
  const [atual, setAtual] = useState(proposta);
  const [resultado, setResultado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const aberta = propostaAberta(atual);
  const permitido = podeConfirmarProposta(atual.tipo, papel);

  async function resolverComo(acao: "confirmar" | "recusar") {
    setErro(null);
    try {
      const r = await resolver.mutateAsync({ id: atual.id, acao });
      setAtual(r.proposta ?? { ...atual, status: acao === "confirmar" ? "CONFIRMADA" : "RECUSADA" });
      setResultado(r.mensagem ?? (acao === "confirmar" ? "Feito." : "Proposta recusada."));
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }

  return (
    <Cartao className="space-y-2 border-marca/30">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase text-marca">{ROTULO_PROPOSTA[atual.tipo]}</p>
          <p className="font-bold">{atual.titulo}</p>
        </div>
        <Selo tom={TOM[atual.status]}>{ROTULO_STATUS[atual.status]}</Selo>
      </div>
      <p className="text-sm text-neutral-700">{atual.resumo}</p>
      <ul className="list-inside list-disc text-sm text-neutral-600">
        {detalhes(atual).map((l) => <li key={l}>{l}</li>)}
      </ul>
      {resultado ? <p className="text-sm font-medium text-emerald-700">{resultado}</p> : null}
      {erro ? <p role="alert" className="text-sm font-medium text-red-700">{erro}</p> : null}
      {aberta && !permitido ? <p className="text-sm text-neutral-500">Só o dono pode confirmar esta mudança.</p> : null}
      {aberta ? (
        <div className="grid grid-cols-2 gap-2">
          <Botao variante="secundario" disabled={resolver.isPending} onClick={() => resolverComo("recusar")}><X className="size-5" /> Recusar</Botao>
          <Botao disabled={resolver.isPending || !permitido} onClick={() => resolverComo("confirmar")}><Check className="size-5" /> Confirmar</Botao>
        </div>
      ) : null}
    </Cartao>
  );
}
