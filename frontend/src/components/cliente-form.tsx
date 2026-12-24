"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { clienteInputSchema, motivoSchema, type ClienteInput } from "@borracharia/shared";
import { z } from "zod";
import { Botao, Campo, Input, Textarea } from "@/components/ui";

/** Formulário de texto: campos vazios viram null no envio. Com `exigirMotivo`, a edição pede o porquê. */
const formSchema = z.object({
  nome: clienteInputSchema.shape.nome,
  telefone: z.string().trim().max(20),
  observacao: z.string().trim().max(300),
  motivo: z.string(),
});
type Valores = z.infer<typeof formSchema>;

export interface ClienteFormEnvio {
  dados: ClienteInput;
  motivo: string;
}

export function ClienteForm({
  inicial,
  exigirMotivo,
  rotuloEnvio,
  onEnviar,
}: {
  inicial?: Partial<ClienteInput>;
  exigirMotivo: boolean;
  rotuloEnvio: string;
  onEnviar: (e: ClienteFormEnvio) => Promise<void>;
}) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Valores>({
    resolver: zodResolver(formSchema),
    defaultValues: { nome: inicial?.nome ?? "", telefone: inicial?.telefone ?? "", observacao: inicial?.observacao ?? "", motivo: "" },
  });

  async function enviar(v: Valores) {
    if (exigirMotivo) {
      const m = motivoSchema.safeParse(v.motivo);
      if (!m.success) {
        setError("motivo", { message: m.error.issues[0]?.message ?? "Informe o motivo" });
        return;
      }
    }
    const dados = clienteInputSchema.safeParse({
      nome: v.nome,
      telefone: v.telefone === "" ? null : v.telefone,
      observacao: v.observacao === "" ? null : v.observacao,
    });
    if (!dados.success) {
      const issue = dados.error.issues[0];
      const campo = issue?.path[0] === "telefone" ? "telefone" : issue?.path[0] === "observacao" ? "observacao" : "nome";
      setError(campo, { message: issue?.message ?? "Dado inválido" });
      return;
    }
    await onEnviar({ dados: dados.data, motivo: v.motivo.trim() });
  }

  return (
    <form
      onSubmit={(e) => {
        // Este formulário pode estar dentro de outro (ex.: "Novo cliente" na tela de venda). O React
        // propaga o evento de envio para os formulários de fora; sem isto, cadastrar o cliente também
        // enviaria a venda e a página recarregava.
        e.stopPropagation();
        void handleSubmit(enviar)(e);
      }}
      className="space-y-4"
    >
      <Campo rotulo="Nome" erro={errors.nome?.message}><Input autoComplete="off" {...register("nome")} /></Campo>
      <Campo rotulo="Telefone (opcional)" erro={errors.telefone?.message}><Input type="tel" inputMode="tel" autoComplete="off" placeholder="(11) 99999-0000" {...register("telefone")} /></Campo>
      <Campo rotulo="Observação (opcional)" erro={errors.observacao?.message}><Textarea rows={2} {...register("observacao")} /></Campo>
      {exigirMotivo ? (
        <Campo rotulo="Motivo da alteração" erro={errors.motivo?.message} dica="Obrigatório.">
          <Textarea rows={2} placeholder="Ex.: telefone novo informado pelo cliente" {...register("motivo")} />
        </Campo>
      ) : null}
      <Botao type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Salvando…" : rotuloEnvio}</Botao>
    </form>
  );
}
