"use client";

import { useState } from "react";
import { TriangleAlert, WandSparkles } from "lucide-react";
import { mesmoNomeDeProduto, sugerirNome, type Categoria } from "@borracharia/shared";
import { Botao } from "@/components/ui";
import { useProdutos } from "@/hooks/use-produtos";
import { errosDosAtributos, montarAtributos, type CamposAtributos } from "@/lib/produto-atributos";

interface Props {
  categoria: Categoria;
  /** Características como estão no formulário. */
  campos: CamposAtributos;
  /** Características marcadas como "não se aplica". */
  marcadas: readonly string[];
  /** Código do produto como está no formulário: entra no nome do filtro. */
  codigo: string | null;
  nomeAtual: string;
  /** Produto em edição: o próprio nome não conta como repetido. */
  produtoId: string | undefined;
  onUsar: (nome: string) => void;
}

/** Botão "Sugerir nome": mostra o nome montado pelas características, que só entra no campo se a pessoa aceitar. */
export function SugestaoNome(props: Props) {
  const [aberta, setAberta] = useState(false);
  if (!aberta) {
    return (
      <button type="button" onClick={() => setAberta(true)} className="!mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-marca-escuro outline-none hover:underline focus-visible:ring-2 focus-visible:ring-marca">
        <WandSparkles aria-hidden className="size-4" /> Sugerir nome
      </button>
    );
  }
  return <Previa {...props} onFechar={() => setAberta(false)} />;
}

function Previa({ categoria, campos, marcadas, codigo, nomeAtual, produtoId, onUsar, onFechar }: Props & { onFechar: () => void }) {
  // O nome é único também entre os desativados.
  const produtos = useProdutos({ incluirInativos: true });
  const atributos = montarAtributos(categoria.atributos, campos, marcadas);
  const invalidas = errosDosAtributos(categoria, atributos, false);
  const nome = sugerirNome({ categoria: categoria.nome, atributos: Object.fromEntries(Object.entries(atributos).filter(([k]) => !invalidas[k])), codigo, definicoes: categoria.atributos });
  const repetido = nome === null ? undefined : produtos.data?.find((p) => p.id !== produtoId && mesmoNomeDeProduto(p.nome, nome));
  const jaEh = nome !== null && nomeAtual.trim() === nome;

  return (
    <div role="group" aria-label="Nome sugerido" aria-live="polite" className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
      <p className="text-sm text-neutral-600">{nome === null ? "Preencha as características abaixo para sugerir um nome." : "Nome sugerido pelas características"}</p>
      {nome === null ? null : <p className="break-words font-semibold text-neutral-900">{nome}</p>}
      {repetido ? (
        <p className="flex items-start gap-1.5 text-sm font-medium text-amber-800">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>Já existe um produto{repetido.ativo ? "" : " desativado"} com esse nome. Veja se não é o mesmo ou mude o nome antes de salvar.</span>
        </p>
      ) : null}
      {nome !== null && produtos.isError ? <p className="text-sm text-neutral-600">Não foi possível conferir se o nome já existe.</p> : null}
      <div className="flex flex-wrap gap-2">
        {nome === null ? null : (
          <Botao className="min-h-11 text-sm" disabled={jaEh || produtos.isLoading} onClick={() => { onUsar(nome); onFechar(); }}>{jaEh ? "O nome já é este" : produtos.isLoading ? "Conferindo…" : "Usar este nome"}</Botao>
        )}
        <Botao variante="secundario" className="min-h-11 text-sm" onClick={onFechar}>Fechar</Botao>
      </div>
    </div>
  );
}
