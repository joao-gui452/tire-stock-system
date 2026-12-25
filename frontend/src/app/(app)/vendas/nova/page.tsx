"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Minus, Plus, Search, Trash2 } from "lucide-react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { MOTIVO_MIN_CHARS, vendaInputSchema, type Produto } from "@borracharia/shared";
import { Botao, Campo, Cartao, Input, Selo } from "@/components/ui";
import { SeletorCliente, type ClienteEscolhido } from "@/components/seletor-cliente";
import { useProdutos } from "@/hooks/use-produtos";
import { useCriarVenda } from "@/hooks/use-vendas";
import { mensagemDeErro } from "@/lib/api-client";
import { formatarMoeda } from "@/lib/utils";
import { precoDifereDaTabela, resumirCarrinho, rotuloVariacao, variacaoPreco } from "@/lib/venda-calculos";
import { useAuthStore } from "@/store/auth-store";

const MAX_RESULTADOS = 12;

/** Item do carrinho: carrega os dados do produto (saldo, tabela, custo) para validar e calcular sem nova consulta. */
const itemFormSchema = z
  .object({
    produtoId: z.string().uuid(),
    nome: z.string(),
    saldo: z.number().int(),
    precoTabela: z.number().nullable(),
    custo: z.number().nullable(),
    quantidade: z.number({ invalid_type_error: "Informe a quantidade" }).int("Quantidade inteira").min(1, "Mínimo 1"),
    precoUnitario: z.number({ invalid_type_error: "Informe o preço" }).min(0, "Preço inválido").max(1_000_000).multipleOf(0.01, "Use centavos (2 casas)"),
    motivoPreco: z.string(),
  })
  .superRefine((i, ctx) => {
    if (i.quantidade > i.saldo) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["quantidade"], message: `Só há ${i.saldo} em estoque` });
    }
    if (precoDifereDaTabela(i.precoTabela, i.precoUnitario) && i.motivoPreco.trim().length < MOTIVO_MIN_CHARS) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["motivoPreco"], message: `Explique o motivo do preço (mín. ${MOTIVO_MIN_CHARS} letras)` });
    }
  });

const formSchema = z.object({
  itens: z.array(itemFormSchema).min(1, "Adicione ao menos um produto"),
});
type FormVenda = z.infer<typeof formSchema>;
type ItemForm = FormVenda["itens"][number];

function paraItem(p: Produto): ItemForm {
  return { produtoId: p.id, nome: p.nome, saldo: p.saldo, precoTabela: p.precoTabela, custo: p.custo, quantidade: 1, precoUnitario: p.precoTabela ?? 0, motivoPreco: "" };
}

export default function NovaVendaPage() {
  const router = useRouter();
  const criar = useCriarVenda();
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const [busca, setBusca] = useState("");
  const [cliente, setCliente] = useState<ClienteEscolhido | null>(null);
  const termo = busca.trim();
  const { data: achados, isFetching } = useProdutos(termo ? { q: termo } : {});

  const { register, control, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<FormVenda>({
    resolver: zodResolver(formSchema),
    defaultValues: { itens: [] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "itens" });
  const itens = watch("itens");

  const resumo = useMemo(
    () =>
      resumirCarrinho(
        itens.map((i) => ({
          quantidade: Number.isFinite(i.quantidade) ? i.quantidade : 0,
          precoCobrado: Number.isFinite(i.precoUnitario) ? i.precoUnitario : 0,
          precoTabela: i.precoTabela,
          custo: i.custo,
        })),
      ),
    [itens],
  );

  function adicionar(p: Produto) {
    const indice = itens.findIndex((i) => i.produtoId === p.id);
    if (indice >= 0) {
      const atual = itens[indice];
      if (atual && atual.quantidade < atual.saldo) setValue(`itens.${indice}.quantidade`, atual.quantidade + 1, { shouldValidate: true });
      else toast.info(`Só há ${p.saldo} de "${p.nome}" em estoque`);
      return;
    }
    append(paraItem(p));
    setBusca("");
  }

  function alterarQuantidade(indice: number, delta: 1 | -1) {
    const atual = itens[indice];
    if (!atual) return;
    const nova = (Number.isFinite(atual.quantidade) ? atual.quantidade : 0) + delta;
    if (nova < 1) return;
    if (nova > atual.saldo) {
      toast.info(`Só há ${atual.saldo} em estoque`);
      return;
    }
    setValue(`itens.${indice}.quantidade`, nova, { shouldValidate: true });
  }

  async function finalizar(v: FormVenda) {
    const payload = vendaInputSchema.safeParse({
      clienteId: cliente?.id ?? null,
      itens: v.itens.map((i) => ({
        produtoId: i.produtoId,
        quantidade: i.quantidade,
        precoUnitario: i.precoUnitario,
        motivoPreco: precoDifereDaTabela(i.precoTabela, i.precoUnitario) ? i.motivoPreco.trim() : null,
      })),
    });
    if (!payload.success) {
      toast.error(payload.error.issues[0]?.message ?? "Confira os dados da venda");
      return;
    }
    try {
      const venda = await criar.mutateAsync(payload.data);
      toast.success(`Venda #${venda.numero} registrada`);
      router.push(`/vendas/${venda.id}`);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  const resultados = (achados ?? []).slice(0, MAX_RESULTADOS);

  return (
    <form onSubmit={handleSubmit(finalizar)} className="space-y-4">
      <div className="flex items-center gap-2">
        <Botao variante="fantasma" className="px-3" onClick={() => router.back()} aria-label="Voltar"><ArrowLeft className="size-5" /></Botao>
        <h1 className="text-2xl font-bold">Nova venda</h1>
      </div>

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        {/* Busca e escolha de produto */}
        <section className="space-y-2" aria-label="Buscar produto">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
            <Input className="pl-10" type="search" placeholder="Buscar produto (nome ou código)" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
          </div>
          {termo === "" ? <p className="py-2 text-sm text-neutral-500">Digite para buscar e toque no produto para adicionar.</p> : null}
          {termo !== "" && isFetching && resultados.length === 0 ? <p className="text-sm text-neutral-500">Buscando…</p> : null}
          {termo !== "" && !isFetching && resultados.length === 0 ? <p className="py-2 text-sm text-neutral-500">Nenhum produto encontrado.</p> : null}
          <ul className="grid gap-2">
            {termo !== "" &&
              resultados.map((p) => {
                const semEstoque = p.saldo <= 0;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={semEstoque}
                      onClick={() => adicionar(p)}
                      className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-3 text-left active:bg-neutral-100 disabled:opacity-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.nome}</span>
                        <span className="text-sm text-neutral-600">{formatarMoeda(p.precoTabela)}{p.precoTabela === null ? " (sem preço)" : ""}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-xl font-extrabold leading-none">{p.saldo}</span>
                        {semEstoque ? <Selo tom="perigo">Zerado</Selo> : <Plus className="ml-auto mt-1 size-5 text-marca" />}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>

        {/* Carrinho */}
        <section className="space-y-3" aria-label="Carrinho">
          <h2 className="text-lg font-bold">Carrinho</h2>
          {fields.length === 0 ? <Cartao><p className="text-center text-neutral-500">Nenhum produto adicionado.</p></Cartao> : null}
          {errors.itens?.message ?? errors.itens?.root?.message ? <p className="text-sm font-medium text-red-600">{errors.itens?.message ?? errors.itens?.root?.message}</p> : null}

          {fields.map((campo, i) => {
            const item = itens[i];
            if (!item) return null;
            const preco = Number.isFinite(item.precoUnitario) ? item.precoUnitario : 0;
            const difere = precoDifereDaTabela(item.precoTabela, preco);
            const variacao = variacaoPreco(item.precoTabela, preco);
            const erroItem = errors.itens?.[i];
            return (
              <Cartao key={campo.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{item.nome}</p>
                    <p className="text-xs text-neutral-500">Tabela {formatarMoeda(item.precoTabela)} · estoque {item.saldo}</p>
                  </div>
                  <Botao variante="fantasma" className="px-3 text-red-600" onClick={() => remove(i)} aria-label={`Remover ${item.nome}`}><Trash2 className="size-5" /></Botao>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Campo rotulo="Quantidade" erro={erroItem?.quantidade?.message}>
                    <div className="flex items-center gap-1">
                      <Botao variante="secundario" className="px-3" onClick={() => alterarQuantidade(i, -1)} disabled={item.quantidade <= 1} aria-label="Diminuir"><Minus className="size-5" /></Botao>
                      <Input className="px-1 text-center" type="number" inputMode="numeric" min="1" step="1" {...register(`itens.${i}.quantidade`, { valueAsNumber: true })} />
                      <Botao variante="secundario" className="px-3" onClick={() => alterarQuantidade(i, 1)} aria-label="Aumentar"><Plus className="size-5" /></Botao>
                    </div>
                  </Campo>
                  <Campo rotulo="Preço unitário (R$)" erro={erroItem?.precoUnitario?.message}>
                    <Input type="number" inputMode="decimal" min="0" step="0.01" {...register(`itens.${i}.precoUnitario`, { valueAsNumber: true })} />
                  </Campo>
                </div>

                {difere ? (
                  <div className="space-y-2 rounded-xl bg-amber-50 p-3">
                    <p className="text-sm font-semibold text-amber-800">
                      {variacao === null ? "Produto sem preço de tabela" : rotuloVariacao(variacao)}
                    </p>
                    <Campo rotulo="Motivo do preço (obrigatório)" erro={erroItem?.motivoPreco?.message}>
                      <Input placeholder="Ex.: cliente antigo, pagamento à vista" {...register(`itens.${i}.motivoPreco`)} />
                    </Campo>
                  </div>
                ) : null}

                {ehDono && item.custo === null ? <Selo tom="alerta">Sem custo cadastrado: lucro não conta este item</Selo> : null}
                <p className="text-right text-sm text-neutral-600">Subtotal <b className="text-neutral-900">{formatarMoeda(preco * (Number.isFinite(item.quantidade) ? item.quantidade : 0))}</b></p>
              </Cartao>
            );
          })}

          <Campo rotulo="Cliente (opcional)">
            <SeletorCliente valor={cliente} onChange={setCliente} />
          </Campo>
        </section>
      </div>

      {/* Barra de finalização: fica acima da navegação inferior no celular */}
      <div className="sticky bottom-[calc(var(--nav-h,4.25rem)+0.5rem)] z-30 rounded-2xl border border-neutral-200 bg-white p-3 shadow-lg md:bottom-4">
        <div className="mb-2 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs text-neutral-500">Total</p>
            <p className="text-3xl font-extrabold leading-none">{formatarMoeda(resumo.total)}</p>
          </div>
          {ehDono ? <div className="text-right text-sm">
            <p className="text-neutral-500">Lucro estimado</p>
            <p className="font-bold text-emerald-700">{formatarMoeda(resumo.lucro)}</p>
            {resumo.itensSemCusto > 0 ? <p className="text-xs text-amber-700">{resumo.itensSemCusto} item(ns) sem custo</p> : null}
          </div> : null}
        </div>
        <Botao type="submit" className="min-h-14 w-full text-lg" disabled={isSubmitting || fields.length === 0}>
          {isSubmitting ? "Finalizando…" : "Finalizar venda"}
        </Botao>
      </div>
    </form>
  );
}
