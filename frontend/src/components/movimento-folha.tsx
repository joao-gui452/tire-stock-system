"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { motivoSchema, type Produto, type TipoMovimentoManual } from "@borracharia/shared";
import { useRegistrarMovimentos } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { Botao, Campo, Folha, Input, Selecao, Textarea } from "@/components/ui";

type Opcao = "COMPRA" | "AJUSTE_MAIS" | "AJUSTE_MENOS" | "PERDA";
const OPCOES: { valor: Opcao; rotulo: string; tipo: TipoMovimentoManual; sinal: 1 | -1 }[] = [
  { valor: "COMPRA", rotulo: "Entrada (compra)", tipo: "COMPRA", sinal: 1 },
  { valor: "AJUSTE_MAIS", rotulo: "Ajuste: sobrou", tipo: "AJUSTE", sinal: 1 },
  { valor: "AJUSTE_MENOS", rotulo: "Ajuste: faltou", tipo: "AJUSTE", sinal: -1 },
  { valor: "PERDA", rotulo: "Perda / avaria", tipo: "PERDA", sinal: -1 },
];

interface Valores { opcao: Opcao; quantidade: number; precoUnitario: number | null; motivo: string }

export function MovimentoFolha({ produto, aberta, onFechar }: { produto: Produto; aberta: boolean; onFechar: () => void }) {
  const registrar = useRegistrarMovimentos();
  const [erroMotivo, setErroMotivo] = useState<string>();
  const { register, control, handleSubmit, watch, reset, formState: { isSubmitting } } = useForm<Valores>({
    defaultValues: { opcao: "COMPRA", quantidade: 1, precoUnitario: null, motivo: "" },
  });
  const opcao = watch("opcao");

  async function enviar(v: Valores) {
    const motivo = motivoSchema.safeParse(v.motivo);
    if (!motivo.success) {
      setErroMotivo(motivo.error.issues[0]?.message);
      return;
    }
    setErroMotivo(undefined);
    const o = OPCOES.find((x) => x.valor === v.opcao);
    if (!o || !Number.isInteger(v.quantidade) || v.quantidade < 1) {
      toast.error("Informe uma quantidade inteira maior que zero");
      return;
    }
    try {
      await registrar.mutateAsync({
        motivo: motivo.data,
        itens: [{ produtoId: produto.id, tipo: o.tipo, quantidade: o.sinal * v.quantidade, precoUnitario: o.tipo === "COMPRA" ? v.precoUnitario : null }],
      });
      toast.success("Movimento registrado");
      reset();
      onFechar();
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  return (
    <Folha aberta={aberta} titulo={`Movimentar: ${produto.nome}`} onFechar={onFechar}>
      <form onSubmit={handleSubmit(enviar)} className="space-y-4">
        <p className="text-sm text-neutral-500">Estoque atual: <b className="text-neutral-900">{produto.saldo}</b></p>
        <Campo rotulo="Tipo">
          <Controller control={control} name="opcao" render={({ field }) => <Selecao titulo="Tipo" opcoes={OPCOES} valor={field.value} onMudar={field.onChange} refCampo={field.ref} />} />
        </Campo>
        <Campo rotulo="Quantidade"><Input type="number" inputMode="numeric" min="1" step="1" {...register("quantidade", { valueAsNumber: true })} /></Campo>
        {opcao === "COMPRA" ? (
          <Campo rotulo="Custo unitário (opcional)"><Input type="number" inputMode="decimal" min="0" step="0.01" {...register("precoUnitario", { setValueAs: (x) => (x === "" || x == null ? null : Number(x)) })} /></Campo>
        ) : null}
        <Campo rotulo="Motivo" erro={erroMotivo} dica="Obrigatório. Ex.: compra do fornecedor X, contagem do estoque, pneu furado."><Textarea {...register("motivo")} /></Campo>
        <Botao type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Registrando…" : "Registrar"}</Botao>
      </form>
    </Folha>
  );
}
