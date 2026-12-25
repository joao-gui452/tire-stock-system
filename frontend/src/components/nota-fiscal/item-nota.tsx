"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, Search } from "lucide-react";
import { toast } from "sonner";
import { motivoSchema, quantidadeEmEstoque, type CandidatoProduto, type ItemNota, type ItemNotaPatch, type Nota, type Produto } from "@borracharia/shared";
import { ProdutoForm } from "@/components/produto-form";
import { Botao, Campo, Input } from "@/components/ui";
import { SeloSituacao } from "@/components/nota-fiscal/selos";
import { useAtualizarItemNota, useSugestoesItem } from "@/hooks/use-notas-fiscais";
import { useProdutos } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { lerFator, ROTULO_METODO, situacaoItem } from "@/lib/nota-fiscal";
import { cn, formatarMoeda, formatarPercentual } from "@/lib/utils";

type Modo = "VINCULAR" | "CRIAR" | "IGNORAR";
interface Escolha { id: string; nome: string; saldo: number }

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const modoInicial = (i: ItemNota): Modo => (i.destino === "NOVO" ? "CRIAR" : i.destino === "IGNORADO" ? "IGNORAR" : "VINCULAR");

function Aviso({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /><div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return <div className={cn("flex justify-between gap-3", forte && "border-t border-neutral-200 pt-1 font-semibold")}><dt>{rotulo}</dt><dd className="tabular-nums">{valor}</dd></div>;
}

/** Conteúdo da folha de um item: o que veio na nota, quanto custa e para onde vai. */
export function DetalheItemNota({ nota, item: i, onPronto }: { nota: Nota; item: ItemNota; onPronto: () => void }) {
  const editavel = nota.status === "PENDENTE";
  const incluidas = [
    ["Produtos", i.valorProduto, true], ["Desconto", -i.valorDesconto, true], ["Frete e despesas", i.valorFrete, nota.incluirFrete],
    ["IPI", i.valorIpi, nota.incluirIpi], ["ICMS-ST", i.valorSt, nota.incluirSt],
  ] as const;

  return (
    <div className="space-y-4 pb-2">
      <div>
        <p className="break-words font-semibold">{i.descricao}</p>
        <p className="text-xs text-neutral-500">Código {i.codigoFornecedor} · {numero.format(i.quantidade)} {i.unidade} × {formatarMoeda(i.valorUnitario)}{i.ean ? ` · barras ${i.ean}` : ""}</p>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <SeloSituacao situacao={situacaoItem(i)} />
          <span>{i.produto?.nome ?? i.produtoNovo?.nome ?? i.motivoIgnorar ?? ""}</span>
          {i.metodo && i.produto ? <span className="text-xs text-neutral-500">{ROTULO_METODO[i.metodo]}</span> : null}
        </p>
      </div>

      <dl className="space-y-1 rounded-xl bg-neutral-50 p-3 text-sm">
        {incluidas.filter(([, v]) => v !== 0).map(([rotulo, v, entra]) => <Linha key={rotulo} rotulo={entra ? rotulo : `${rotulo} (fora do custo)`} valor={formatarMoeda(v)} />)}
        <Linha rotulo="Custo do item" valor={formatarMoeda(i.custoTotal)} forte />
        {i.quantidadeEstoque !== null ? <Linha rotulo={`Por unidade (${numero.format(i.quantidadeEstoque)} no estoque)`} valor={formatarMoeda(i.custoUnitario)} /> : null}
      </dl>

      {i.avisos.map((a) => <Aviso key={a}>{a}</Aviso>)}
      {editavel ? <Resolver key={i.nItem} nota={nota} item={i} onPronto={onPronto} /> : null}
    </div>
  );
}

function Resolver({ nota, item: i, onPronto }: { nota: Nota; item: ItemNota; onPronto: () => void }) {
  const atualizar = useAtualizarItemNota(nota.id);
  const [modo, setModo] = useState<Modo>(() => modoInicial(i));
  const [fatorTexto, setFatorTexto] = useState(() => numero.format(i.fator).replace(/\./g, ""));
  const [motivo, setMotivo] = useState(i.motivoIgnorar ?? "");
  const fator = lerFator(fatorTexto);
  const quantidade = fator === null ? null : quantidadeEmEstoque(i.quantidade, fator);
  const custo = i.pendencias.find((p) => p.codigo === "CUSTO");

  /** Fecha quando a linha ficou resolvida; se ainda falta algo (ex.: conferir o custo), continua aberta mostrando. */
  async function aplicar(patch: ItemNotaPatch) {
    try {
      const nova = await atualizar.mutateAsync({ nItem: i.nItem, patch });
      const atual = nova.itens.find((x) => x.nItem === i.nItem);
      if (atual && atual.pendencias.length === 0) onPronto();
      else if (atual?.pendencias[0] && patch.acao !== "REABRIR") toast.info(atual.pendencias[0].mensagem);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }
  function comFator(fazer: (fator: number) => Promise<void>): Promise<void> {
    if (fator !== null && quantidade !== null) return fazer(fator);
    toast.error("A quantidade no estoque precisa dar um número inteiro");
    return Promise.resolve();
  }

  const campoFator = (
    <Campo
      rotulo={`Quantas unidades do estoque vêm em cada ${i.unidade}?`}
      erro={fator === null ? "Digite um número maior que zero" : quantidade === null ? `${numero.format(i.quantidade)} × ${fatorTexto} não dá uma quantidade inteira` : undefined}
      dica={`${numero.format(i.quantidade)} ${i.unidade} × ${fatorTexto} = ${quantidade ?? 0} no estoque`}
    >
      <Input inputMode="decimal" autoComplete="off" value={fatorTexto} onChange={(e) => setFatorTexto(e.target.value)} />
    </Campo>
  );

  return (
    <div className="space-y-4">
      {custo && i.produto ? (
        <Aviso>
          <p>{custo.mensagem}{i.variacaoCusto !== null ? ` (${i.variacaoCusto > 0 ? "+" : ""}${formatarPercentual(i.variacaoCusto)})` : ""}.</p>
          {i.custoNovo !== null && i.variacaoCusto !== null ? (
            <Botao className="mt-2 w-full" disabled={atualizar.isPending} onClick={() => void aplicar({ acao: "CONFERIR_CUSTO", custo: i.custoNovo ?? 0 })}><Check aria-hidden className="size-5" /> O custo novo está certo</Botao>
          ) : null}
        </Aviso>
      ) : null}
      {i.pendencias.filter((p) => p.codigo === "PRODUTO" || p.codigo === "FATOR").map((p) => <Aviso key={p.codigo}>{p.mensagem}</Aviso>)}

      <div role="group" aria-label="O que fazer com este item" className="grid grid-cols-3 gap-2">
        {([["VINCULAR", "Já tenho"], ["CRIAR", "É novo"], ["IGNORAR", "Ignorar"]] as const).map(([m, rotulo]) => (
          <Botao key={m} variante={modo === m ? "primario" : "secundario"} aria-pressed={modo === m} className="px-2 text-sm" onClick={() => setModo(m)}>{rotulo}</Botao>
        ))}
      </div>

      {modo === "VINCULAR" ? <Vincular nota={nota} item={i} campoFator={campoFator} ocupado={atualizar.isPending} onUsar={(produtoId) => comFator((f) => aplicar({ acao: "VINCULAR", produtoId, fator: f }))} /> : null}
      {modo === "CRIAR" ? <Criar nota={nota} item={i} campoFator={campoFator} onCriar={(produto) => comFator((f) => aplicar({ acao: "CRIAR", produto, fator: f }))} /> : null}
      {modo === "IGNORAR" ? (
        <div className="space-y-3">
          <Campo rotulo="Por que este item não entra no estoque?" dica="Ex.: brinde, uso próprio, não veio na entrega">
            <Input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
          <Botao className="w-full" disabled={!motivoSchema.safeParse(motivo).success || atualizar.isPending} onClick={() => void aplicar({ acao: "IGNORAR", motivo: motivo.trim() })}>Ignorar este item</Botao>
        </div>
      ) : null}
    </div>
  );
}

function Vincular({ nota, item: i, campoFator, ocupado, onUsar }: { nota: Nota; item: ItemNota; campoFator: ReactNode; ocupado: boolean; onUsar: (produtoId: string) => Promise<void> }) {
  const [busca, setBusca] = useState("");
  const [escolha, setEscolha] = useState<Escolha | null>(i.produto);
  const termo = busca.trim();
  const sugestoes = useSugestoesItem(nota.id, i.nItem);
  const { data: achados } = useProdutos(termo ? { q: termo } : {});
  const lista: Escolha[] = termo
    ? (achados ?? []).slice(0, 8).map((p: Produto) => ({ id: p.id, nome: p.nome, saldo: p.saldo }))
    : (sugestoes.data?.produtos ?? []).map((c: CandidatoProduto) => ({ id: c.produtoId, nome: c.nome, saldo: c.saldo }));
  const opcoes = escolha && !lista.some((p) => p.id === escolha.id) ? [escolha, ...lista] : lista;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
        <Input className="pl-10" type="search" aria-label="Buscar produto" placeholder="Buscar produto" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {opcoes.length === 0 ? <p className="text-sm text-neutral-500">{termo ? "Nenhum produto com esse nome." : sugestoes.isLoading ? "Procurando parecidos…" : "Nenhum produto parecido. Busque pelo nome ou toque em “É novo”."}</p> : null}
      <ul className="divide-y rounded-xl border border-neutral-200 empty:hidden">
        {opcoes.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={escolha?.id === p.id} onClick={() => setEscolha(p)} className={cn("flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left active:bg-neutral-100", escolha?.id === p.id && "bg-marca-claro font-semibold")}>
              <Check aria-hidden className={cn("size-5 shrink-0 text-marca", escolha?.id !== p.id && "invisible")} />
              <span className="min-w-0 flex-1 break-words">{p.nome}</span>
              <span className="shrink-0 text-xs font-normal text-neutral-500">estoque {p.saldo}</span>
            </button>
          </li>
        ))}
      </ul>
      {campoFator}
      <Botao className="w-full" disabled={!escolha || ocupado} onClick={() => escolha && void onUsar(escolha.id)}>Usar este produto</Botao>
    </div>
  );
}

function Criar({ nota, item: i, campoFator, onCriar }: { nota: Nota; item: ItemNota; campoFator: ReactNode; onCriar: (p: Extract<ItemNotaPatch, { acao: "CRIAR" }>["produto"]) => Promise<void> }) {
  const sugestoes = useSugestoesItem(nota.id, i.nItem);
  const novo = sugestoes.data?.novo;
  const rascunho = i.produtoNovo ?? (novo ? { nome: novo.nome, atributos: novo.atributos, unidade: novo.unidade, ...(novo.categoria ? { categoria: novo.categoria } : {}) } : null);
  if (!rascunho) return <p className="text-sm text-neutral-500">{sugestoes.isError ? "Não foi possível carregar a sugestão." : "Carregando…"}</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-neutral-600">O produto só é cadastrado quando você confirmar a nota. O custo e o fornecedor vêm dela. Dá para deixar o preço em branco e preencher depois.</p>
      {campoFator}
      <ProdutoForm semCusto rotuloSalvar="Criar ao confirmar a nota" rascunho={rascunho} onSalvar={({ custo: _custo, fornecedorId: _fornecedorId, ...produto }) => onCriar(produto)} />
    </div>
  );
}
