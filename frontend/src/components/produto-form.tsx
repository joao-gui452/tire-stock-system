"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CATEGORIAS_PADRAO, UNIDADES, VEICULOS, motivoSchema, produtoInputSchema, type Produto, type ProdutoInput } from "@borracharia/shared";
import { z } from "zod";
import { Botao, Campo, Input, Select, Textarea } from "@/components/ui";

const numeroOuNulo = (v: unknown): number | null => (v === "" || v === null || v === undefined || Number.isNaN(v) ? null : Number(v));
const textoOuNulo = (v: string): string | null => (v.trim() === "" ? null : v);

const formSchema = produtoInputSchema.and(z.object({ motivo: z.string().optional() }));
type Valores = ProdutoInput & { motivo?: string | undefined };

interface Props {
  inicial?: Produto;
  /** Em edição o motivo é obrigatório e só os campos alterados são enviados. */
  onSalvar: (dados: ProdutoInput, motivo?: string) => Promise<void>;
}

export function ProdutoForm({ inicial, onSalvar }: Props) {
  const edicao = Boolean(inicial);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Valores>({
    resolver: zodResolver(formSchema) as never,
    defaultValues: inicial
      ? { ...inicial, motivo: "" }
      : { codigo: null, nome: "", categoria: "Pneu", atributos: {}, veiculo: null, unidade: "un", fornecedorId: null, custo: null, precoTabela: null, estoqueMinimo: 0, motivo: "" },
  });

  async function enviar({ motivo, ...dados }: Valores) {
    if (edicao) {
      const r = motivoSchema.safeParse(motivo);
      if (!r.success) {
        setError("motivo", { message: r.error.issues[0]?.message ?? "Informe o motivo" });
        return;
      }
      return onSalvar(dados as ProdutoInput, r.data);
    }
    return onSalvar(dados as ProdutoInput);
  }

  return (
    <form onSubmit={handleSubmit(enviar)} className="space-y-4">
      <Campo rotulo="Nome" erro={errors.nome?.message}><Input {...register("nome")} /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Categoria" erro={errors.categoria?.message}>
          <Select {...register("categoria")}>{CATEGORIAS_PADRAO.map((c) => <option key={c}>{c}</option>)}</Select>
        </Campo>
        <Campo rotulo="Veículo" erro={errors.veiculo?.message}>
          <Select {...register("veiculo", { setValueAs: textoOuNulo })}><option value="">—</option>{VEICULOS.map((v) => <option key={v}>{v}</option>)}</Select>
        </Campo>
        <Campo rotulo="Código" erro={errors.codigo?.message}><Input {...register("codigo", { setValueAs: textoOuNulo })} /></Campo>
        <Campo rotulo="Unidade" erro={errors.unidade?.message}>
          <Select {...register("unidade")}>{UNIDADES.map((u) => <option key={u}>{u}</option>)}</Select>
        </Campo>
        <Campo rotulo="Custo (R$)" erro={errors.custo?.message}><Input type="number" inputMode="decimal" step="0.01" min="0" {...register("custo", { setValueAs: numeroOuNulo })} /></Campo>
        <Campo rotulo="Preço de tabela (R$)" erro={errors.precoTabela?.message}><Input type="number" inputMode="decimal" step="0.01" min="0" {...register("precoTabela", { setValueAs: numeroOuNulo })} /></Campo>
        <Campo rotulo="Estoque mínimo" erro={errors.estoqueMinimo?.message}><Input type="number" inputMode="numeric" min="0" step="1" {...register("estoqueMinimo", { valueAsNumber: true })} /></Campo>
      </div>
      {edicao ? (
        <Campo rotulo="Motivo da alteração" erro={errors.motivo?.message} dica="Fica registrado na auditoria. Ex.: reajuste do fornecedor.">
          <Textarea {...register("motivo")} />
        </Campo>
      ) : null}
      <Botao type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Salvando…" : "Salvar"}</Botao>
    </form>
  );
}
