"use client";

import { useState } from "react";
import { AlertTriangle, Check, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { fornecedorInputSchema, formatarCnpj, type Nota, type NotaPatch } from "@borracharia/shared";
import { Botao, Campo, Folha, Input, Select, Selo } from "@/components/ui";
import { useFornecedores } from "@/hooks/use-compras";
import { useAtualizarNota } from "@/hooks/use-notas-fiscais";
import { mensagemDeErro } from "@/lib/api-client";

/** Quem é o fornecedor da nota: reconhecido pelo CNPJ, escolhido da lista ou cadastrado ao confirmar. */
export function FornecedorNota({ nota }: { nota: Nota }) {
  const [aberta, setAberta] = useState(false);
  const definido = nota.fornecedor ?? nota.fornecedorNovo;
  const aberto = nota.status === "PENDENTE";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="break-words text-lg font-bold leading-tight">{nota.emitenteNome}</p>
        <p className="text-xs text-neutral-500">CNPJ {formatarCnpj(nota.emitenteCnpj)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          {nota.fornecedor ? <Selo tom="ok"><Check aria-hidden className="mr-1 size-3.5" />Fornecedor</Selo> : null}
          {nota.fornecedorNovo ? <Selo tom="ok"><UserPlus aria-hidden className="mr-1 size-3.5" />Será cadastrado ao confirmar</Selo> : null}
          {definido ? <span className="font-medium">{definido.nome}</span> : <Selo tom="perigo"><AlertTriangle aria-hidden className="mr-1 size-3.5" />Fornecedor ainda não reconhecido</Selo>}
        </p>
      </div>
      {aberto ? <Botao variante={definido ? "secundario" : "primario"} className="text-sm" onClick={() => setAberta(true)}>{definido ? "Trocar" : "Dizer quem é"}</Botao> : null}
      <Folha aberta={aberta} titulo="Fornecedor da nota" onFechar={() => setAberta(false)}>
        <EscolherFornecedor nota={nota} onPronto={() => setAberta(false)} />
      </Folha>
    </div>
  );
}

function EscolherFornecedor({ nota, onPronto }: { nota: Nota; onPronto: () => void }) {
  const { data: fornecedores } = useFornecedores();
  const atualizar = useAtualizarNota(nota.id);
  const [escolhido, setEscolhido] = useState(nota.fornecedor?.id ?? nota.fornecedorSugeridoId ?? "");
  const [nome, setNome] = useState(nota.fornecedorNovo?.nome ?? nota.emitenteNome);
  const [contato, setContato] = useState(nota.fornecedorNovo?.contato ?? "");
  const [prazo, setPrazo] = useState(String(nota.fornecedorNovo?.prazoReposicaoDias ?? 7));
  const sugerido = fornecedores?.find((f) => f.id === nota.fornecedorSugeridoId);

  async function salvar(fornecedor: NonNullable<NotaPatch["fornecedor"]>) {
    try {
      await atualizar.mutateAsync({ fornecedor });
      onPronto();
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }
  function cadastrar() {
    const r = fornecedorInputSchema.safeParse({ nome, contato: contato.trim() || null, prazoReposicaoDias: prazo.trim() === "" ? Number.NaN : Number(prazo) });
    if (r.success) void salvar({ tipo: "NOVO", dados: r.data });
    else toast.error(r.error.issues[0]?.path[0] === "prazoReposicaoDias" ? "O prazo deve ser de 0 a 120 dias" : "Confira o nome e o contato do fornecedor");
  }

  return (
    <div className="space-y-6 pb-2">
      <section className="space-y-3">
        <h3 className="font-semibold">Já está cadastrado</h3>
        {sugerido ? <p className="text-sm text-neutral-600">Parece ser <strong>{sugerido.nome}</strong>.</p> : null}
        <Campo rotulo="Fornecedor" dica="Ao confirmar a nota, o CNPJ fica guardado e o fornecedor passa a ser reconhecido sozinho.">
          <Select value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
            <option value="" disabled>Escolha…</option>
            {(fornecedores ?? []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </Select>
        </Campo>
        <Botao className="w-full" disabled={!escolhido || atualizar.isPending} onClick={() => void salvar({ tipo: "EXISTENTE", fornecedorId: escolhido })}>Usar este fornecedor</Botao>
      </section>
      <section className="space-y-3 border-t border-neutral-200 pt-4">
        <h3 className="font-semibold">É um fornecedor novo</h3>
        <Campo rotulo="Nome"><Input value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Contato (opcional)"><Input value={contato} maxLength={200} onChange={(e) => setContato(e.target.value)} /></Campo>
          <Campo rotulo="Prazo de entrega (dias)"><Input type="number" inputMode="numeric" min={0} max={120} value={prazo} onChange={(e) => setPrazo(e.target.value)} /></Campo>
        </div>
        <Botao variante="secundario" className="w-full" disabled={atualizar.isPending} onClick={cadastrar}><UserPlus aria-hidden className="size-5" /> Cadastrar ao confirmar a nota</Botao>
      </section>
    </div>
  );
}
