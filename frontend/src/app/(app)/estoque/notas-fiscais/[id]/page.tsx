"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Check, Info } from "lucide-react";
import { toast } from "sonner";
import { MOTIVO_MAX_CHARS, MOTIVO_MIN_CHARS, formatarCnpj, type ItemNota, type Nota, type NotaPatch } from "@borracharia/shared";
import { FornecedorNota } from "@/components/nota-fiscal/fornecedor-nota";
import { DetalheItemNota } from "@/components/nota-fiscal/item-nota";
import { SeloSituacao, SeloStatusNota } from "@/components/nota-fiscal/selos";
import { TabelaPlanilha, type Coluna } from "@/components/tabela-planilha";
import { Botao, Campo, Cartao, Folha, Input } from "@/components/ui";
import { useAtualizarNota, useConfirmarNota, useDescartarNota, useNota } from "@/hooks/use-notas-fiscais";
import { mensagemDeErro } from "@/lib/api-client";
import { formatarChave, oQueFalta, resumirNota, ROTULO_METODO, ROTULO_SITUACAO, situacaoItem, type SituacaoItem } from "@/lib/nota-fiscal";
import { cn, formatarData, formatarDataHora, formatarMoeda, formatarPercentual } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const ignorado = (i: ItemNota): boolean => i.destino === "IGNORADO";

function montarColunas(emRevisao: boolean, abrir: (i: ItemNota) => void): Array<Coluna<ItemNota>> {
  return [
    { chave: "situacao", rotulo: "Situação", tipo: "texto", valor: (i) => ROTULO_SITUACAO[situacaoItem(i)], render: (i) => <SeloSituacao situacao={situacaoItem(i)} /> },
    {
      chave: "item", rotulo: "Item da nota", tipo: "texto", valor: (i) => i.descricao, classe: () => "min-w-52 whitespace-normal",
      render: (i) => (
        <button type="button" onClick={() => abrir(i)} className="min-h-11 text-left">
          <span className="block font-semibold text-marca-escuro">{i.descricao}</span>
          <span className="block text-xs text-neutral-500">cód. {i.codigoFornecedor} · {numero.format(i.quantidade)} {i.unidade} × {formatarMoeda(i.valorUnitario)}</span>
        </button>
      ),
    },
    {
      chave: "produto", rotulo: "Produto no estoque", tipo: "texto", valor: (i) => i.produto?.nome ?? i.produtoNovo?.nome ?? null, classe: () => "min-w-44 whitespace-normal",
      render: (i) => {
        const nome = i.produto?.nome ?? i.produtoNovo?.nome;
        const detalhe = ignorado(i) ? i.motivoIgnorar : i.pendencias[0]?.mensagem ?? (i.destino === "NOVO" ? (emRevisao ? "será criado ao confirmar" : "criado com esta nota") : i.metodo ? ROTULO_METODO[i.metodo] : null);
        return <>{nome ? <span className="block">{nome}</span> : null}{detalhe ? <span className={cn("block text-xs", i.pendencias.length > 0 ? "font-medium text-amber-800" : "text-neutral-500")}>{detalhe}</span> : null}</>;
      },
    },
    {
      chave: "entra", rotulo: "Entra", tipo: "numero", valor: (i) => (ignorado(i) ? null : i.quantidadeEstoque), classe: () => "font-bold",
      total: (v) => numero.format(v.filter((i) => !ignorado(i)).reduce((s, i) => s + (i.quantidadeEstoque ?? 0), 0)),
    },
    { chave: "custo", rotulo: "Custo unit.", tipo: "moeda", valor: (i) => (ignorado(i) ? null : i.custoNovo ?? i.custoUnitario) },
    { chave: "antes", rotulo: emRevisao ? "Custo hoje" : "Custo antes", tipo: "moeda", valor: (i) => (emRevisao ? (i.produto?.custo ?? null) : i.custoAnterior) },
    { chave: "variacao", rotulo: "Mudança", tipo: "percentual", valor: (i) => i.variacaoCusto, render: (i) => (i.variacaoCusto === null ? <span className="text-neutral-300">—</span> : `${i.variacaoCusto > 0 ? "+" : ""}${formatarPercentual(i.variacaoCusto)}`) },
    ...(emRevisao
      ? [{
          chave: "estoque", rotulo: "Estoque hoje", tipo: "numero" as const, valor: (i: ItemNota) => i.produto?.saldo ?? null,
        }]
      : []),
    { chave: "total", rotulo: "Custo do item", tipo: "moeda", valor: (i) => (ignorado(i) ? null : i.custoTotal), total: (v) => formatarMoeda(resumirNota(v).custoTotal) },
  ];
}

export default function RevisarNotaPage() {
  const { id } = useParams<{ id: string }>();
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const { data: nota, isLoading, error } = useNota(id, dono);
  if (!dono) return <p className="py-8 text-center text-neutral-500">Apenas o dono lança e consulta notas fiscais.</p>;

  return (
    <div className="space-y-4">
      <Link href="/estoque/notas-fiscais" className="inline-flex min-h-11 items-center gap-1 font-medium text-neutral-600"><ArrowLeft aria-hidden className="size-5" /> Notas fiscais</Link>
      {isLoading ? <p className="text-neutral-500">Carregando…</p> : null}
      {error && !nota ? <p className="text-red-600">{mensagemDeErro(error)}</p> : null}
      {nota ? <Revisao nota={nota} /> : null}
    </div>
  );
}

function Revisao({ nota }: { nota: Nota }) {
  const emRevisao = nota.status === "PENDENTE";
  const [aberto, setAberto] = useState<{ nItem: number; aberta: boolean } | null>(null);
  const abrir = (i: ItemNota) => setAberto({ nItem: i.nItem, aberta: true });
  const colunas = useMemo(() => montarColunas(emRevisao, abrir), [emRevisao]);
  const itemAberto = nota.itens.find((i) => i.nItem === aberto?.nItem);
  const contagem = (["SEM_PRODUTO", "CONFERIR", "NOVO", "CASADO", "IGNORADO"] satisfies SituacaoItem[])
    .map((s) => ({ s, n: nota.itens.filter((i) => situacaoItem(i) === s).length }))
    .filter((c) => c.n > 0);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Nota {nota.numero}</h1>
        <SeloStatusNota status={nota.status} />
      </div>

      {nota.status === "CONFIRMADA" && nota.finalizadaEm ? (
        <Cartao className="border-emerald-300 bg-emerald-50 text-emerald-800">
          <p className="flex items-center gap-2 font-semibold"><Check aria-hidden className="size-5 shrink-0" /> Entrada nº {nota.compraNumero} lançada: {resumirNota(nota.itens).unidades} unidades no estoque.</p>
          <p className="mt-1 text-sm">{formatarDataHora(nota.finalizadaEm)} · {nota.finalizadaPor} · Motivo: {nota.motivoFinal}</p>
          <p className="mt-1 text-sm">A nota não pode mais ser alterada. Para corrigir, faça um ajuste de estoque com motivo na tela do produto.</p>
        </Cartao>
      ) : null}
      {nota.status === "DESCARTADA" && nota.finalizadaEm ? (
        <Cartao className="text-neutral-700">
          <p className="font-semibold">Descartada em {formatarDataHora(nota.finalizadaEm)} por {nota.finalizadaPor}. O estoque não mudou.</p>
          <p className="mt-1 text-sm">Motivo: {nota.motivoFinal}. Para lançar esta nota, envie o XML de novo.</p>
        </Cartao>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        <Cartao className="space-y-3">
          <FornecedorNota nota={nota} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-neutral-500">Emissão</dt><dd className="text-right">{formatarData(nota.emitidaEm)} · série {nota.serie}</dd>
            <dt className="text-neutral-500">Para</dt><dd className="break-words text-right">{nota.destinatarioNome ?? "—"}{nota.destinatarioDocumento ? <span className="block text-xs text-neutral-500">{formatarCnpj(nota.destinatarioDocumento)}</span> : null}</dd>
            <dt className="text-neutral-500">Chave</dt><dd className="break-words text-right font-mono text-xs">{formatarChave(nota.chaveAcesso)}</dd>
          </dl>
        </Cartao>
        <Custos nota={nota} />
      </div>

      {emRevisao ? (
        <div className="space-y-2">
          {nota.avisos.map((a) => (
            <p key={a} className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />{a}</p>
          ))}
          <p className="flex items-start gap-2 text-xs text-neutral-500"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />O sistema conferiu a estrutura do arquivo e o protocolo que vem dentro dele. Ele não consulta a SEFAZ: se o fornecedor cancelou a nota depois, isso não aparece aqui.</p>
        </div>
      ) : null}

      <section aria-label="Itens da nota" className="space-y-2">
        <div className="flex flex-wrap gap-2">{contagem.map(({ s, n }) => <SeloSituacao key={s} situacao={s} total={n} />)}</div>
        <div className="grid max-h-[75dvh] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
          <TabelaPlanilha linhas={nota.itens} colunas={colunas} chaveLinha={(i) => String(i.nItem)} aoTocarLinha={abrir} rodape={emRevisao ? "Toque na linha para resolver o item." : undefined} />
        </div>
      </section>

      {emRevisao ? <Finalizar nota={nota} /> : null}

      <Folha aberta={aberto?.aberta === true && itemAberto !== undefined} titulo={`Item ${aberto?.nItem ?? ""}`} onFechar={() => setAberto((a) => (a ? { ...a, aberta: false } : a))}>
        {itemAberto ? <DetalheItemNota key={itemAberto.nItem} nota={nota} item={itemAberto} onPronto={() => setAberto((a) => (a ? { ...a, aberta: false } : a))} /> : null}
      </Folha>
    </>
  );
}

function Custos({ nota }: { nota: Nota }) {
  const atualizar = useAtualizarNota(nota.id);
  const { totais: t } = nota;
  async function mudar(patch: NotaPatch) {
    try { await atualizar.mutateAsync(patch); } catch (e) { toast.error(mensagemDeErro(e)); }
  }
  const opcoes = [
    { rotulo: "Frete e outras despesas", valor: t.frete, ligado: nota.incluirFrete, patch: { incluirFrete: !nota.incluirFrete } },
    { rotulo: "IPI", valor: t.ipi, ligado: nota.incluirIpi, patch: { incluirIpi: !nota.incluirIpi } },
    { rotulo: "ICMS-ST", valor: t.st, ligado: nota.incluirSt, patch: { incluirSt: !nota.incluirSt } },
  ].filter((o) => o.valor > 0);

  return (
    <Cartao className="space-y-2">
      <p className="text-sm text-neutral-500">Valor total da nota</p>
      <p className="text-3xl font-extrabold">{formatarMoeda(nota.valorTotal)}</p>
      <p className="text-sm text-neutral-600">Produtos {formatarMoeda(t.produtos)}{t.desconto > 0 ? ` · desconto ${formatarMoeda(t.desconto)}` : ""}</p>
      {opcoes.length > 0 ? (
        <fieldset disabled={nota.status !== "PENDENTE" || atualizar.isPending}>
          <legend className="text-sm font-medium">Somar no custo dos produtos</legend>
          {opcoes.map((o) => (
            <label key={o.rotulo} className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={o.ligado} onChange={() => void mudar(o.patch)} className="size-5 accent-marca" />
              <span className="flex-1">{o.rotulo}</span><span className="tabular-nums">{formatarMoeda(o.valor)}</span>
            </label>
          ))}
        </fieldset>
      ) : <p className="text-xs text-neutral-500">Sem frete, IPI ou ICMS-ST nesta nota.</p>}
    </Cartao>
  );
}

function Finalizar({ nota }: { nota: Nota }) {
  const confirmar = useConfirmarNota(nota.id);
  const descartar = useDescartarNota(nota.id);
  // null = ainda não mexeu: acompanha a sugestão, que muda quando o fornecedor é escolhido.
  const [motivoDigitado, setMotivo] = useState<string | null>(null);
  const [motivoDescarte, setMotivoDescarte] = useState("");
  const [folha, setFolha] = useState<"confirmar" | "descartar" | null>(null);
  const motivo = motivoDigitado ?? nota.motivoSugerido;
  const falta = oQueFalta(nota, motivo, MOTIVO_MIN_CHARS);
  const r = resumirNota(nota.itens);

  // Dois toques no mesmo instante chegam antes de o botão desligar; o servidor barra, mas mostraria um erro à toa.
  const executando = useRef(false);
  async function executar(acao: () => Promise<unknown>, sucesso: string) {
    if (executando.current) return;
    executando.current = true;
    try {
      await acao();
      setFolha(null);
      toast.success(sucesso);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setFolha(null);
      toast.error(mensagemDeErro(e));
    } finally {
      executando.current = false;
    }
  }

  return (
    <Cartao className="space-y-3">
      <Campo rotulo="Motivo da entrada" dica="Vale também para os produtos e o fornecedor cadastrados com esta nota.">
        <Input value={motivo} maxLength={MOTIVO_MAX_CHARS} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
      <div className="flex justify-between gap-3 text-sm text-neutral-600"><span>{r.unidades} unidades em {r.itens} {r.itens === 1 ? "item" : "itens"}</span><span className="font-semibold text-neutral-900">{formatarMoeda(r.custoTotal)}</span></div>
      {falta.length > 0 ? <p id="falta" className="flex items-start gap-2 text-sm font-medium text-red-700"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />Falta: {falta.join("; ")}.</p> : null}
      <Botao className="w-full" disabled={falta.length > 0} aria-describedby={falta.length > 0 ? "falta" : undefined} onClick={() => setFolha("confirmar")}><Check aria-hidden className="size-5" /> Confirmar entrada</Botao>
      <Botao variante="fantasma" className="w-full" onClick={() => setFolha("descartar")}>Descartar esta nota</Botao>

      <Folha aberta={folha === "confirmar"} titulo="Confirmar entrada" onFechar={() => setFolha(null)}>
        <div className="space-y-3 pb-2 text-sm">
          <p className="text-base"><strong>{r.unidades} unidades</strong> entram no estoque, custando {formatarMoeda(r.custoTotal)}.</p>
          {nota.fornecedorNovo ? <p>Fornecedor novo: <strong>{nota.fornecedorNovo.nome}</strong></p> : null}
          <Lista titulo="Produtos que serão criados" linhas={r.novos.map((i) => [i.produtoNovo?.nome ?? "", `+${i.quantidadeEstoque} · ${formatarMoeda(i.custoNovo)}`])} />
          <Lista titulo="Custos que mudam" linhas={r.custosAlterados.map((i) => [i.produto?.nome ?? "", `${formatarMoeda(i.produto?.custo ?? null)} → ${formatarMoeda(i.custoNovo)}`])} />
          <Lista titulo="Itens ignorados" linhas={r.ignorados.map((i) => [i.descricao, i.motivoIgnorar ?? ""])} />
          <p>Motivo: <strong>{motivo.trim()}</strong></p>
          <p className="text-neutral-600">Depois de confirmar, a nota não pode ser alterada: correção só com ajuste de estoque.</p>
          <div className="flex gap-2">
            <Botao variante="secundario" className="flex-1" onClick={() => setFolha(null)}>Voltar</Botao>
            <Botao className="flex-1" disabled={confirmar.isPending} onClick={() => void executar(() => confirmar.mutateAsync(motivo.trim()), "Entrada lançada no estoque")}>{confirmar.isPending ? "Lançando…" : "Lançar no estoque"}</Botao>
          </div>
        </div>
      </Folha>

      <Folha aberta={folha === "descartar"} titulo="Descartar esta nota" onFechar={() => setFolha(null)}>
        <div className="space-y-3 pb-2">
          <p className="text-sm text-neutral-600">O estoque não muda e a revisão se perde. Se precisar, dá para enviar o mesmo XML de novo.</p>
          <Campo rotulo="Motivo"><Input value={motivoDescarte} maxLength={MOTIVO_MAX_CHARS} onChange={(e) => setMotivoDescarte(e.target.value)} /></Campo>
          <Botao variante="perigo" className="w-full" disabled={motivoDescarte.trim().length < MOTIVO_MIN_CHARS || descartar.isPending} onClick={() => void executar(() => descartar.mutateAsync(motivoDescarte.trim()), "Nota descartada")}>Descartar</Botao>
        </div>
      </Folha>
    </Cartao>
  );
}

function Lista({ titulo, linhas }: { titulo: string; linhas: Array<[string, string]> }) {
  if (linhas.length === 0) return null;
  return (
    <section>
      <h3 className="font-semibold">{titulo}</h3>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-xl border border-neutral-200">
        {linhas.map(([nome, detalhe], i) => <li key={i} className="flex justify-between gap-3 p-2"><span className="min-w-0 break-words">{nome}</span><span className="shrink-0 text-right font-medium">{detalhe}</span></li>)}
      </ul>
    </section>
  );
}
