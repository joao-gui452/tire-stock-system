"use client";

import { useMemo, useState } from "react";
import Link from "@/components/link";
import { AlertTriangle, Check, ClipboardPaste, FileText, Search, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { compraConfirmarSchema, type CandidatoProduto, type Compra, type Produto } from "@borracharia/shared";
import { Botao, Campo, Cartao, Folha, Input, Selecao, Selo, Textarea } from "@/components/ui";
import { useConfirmarCompra, useCompras, useFornecedores, useInterpretarCompra } from "@/hooks/use-compras";
import { useProdutos } from "@/hooks/use-produtos";
import { mensagemDeErro } from "@/lib/api-client";
import { daPrevia, juntarPorProduto, pendencias, podeConfirmar, repetidos, totais, type LinhaEditavel } from "@/lib/compra-linhas";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const EXEMPLO = "4x 1757013\n2 câmara de ar 14\nbateria moura 60A - 3\n5x óleo litro 20w50 @ 18,90";

export default function EntradaRapidaPage() {
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const interpretar = useInterpretarCompra();
  const confirmar = useConfirmarCompra();
  const { data: fornecedores } = useFornecedores();
  const { data: historico } = useCompras();

  const [texto, setTexto] = useState("");
  const [linhas, setLinhas] = useState<LinhaEditavel[]>([]);
  const [fornecedorId, setFornecedorId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [resumoAberto, setResumoAberto] = useState(false);
  const [feita, setFeita] = useState<Compra | null>(null);

  const itens = useMemo(() => juntarPorProduto(linhas, ehDono), [linhas, ehDono]);
  const tot = useMemo(() => totais(itens), [itens]);
  const pend = pendencias(linhas);
  const juntando = repetidos(linhas);
  const liberado = podeConfirmar(linhas);

  function atualizar(chave: string, mudanca: Partial<LinhaEditavel>) {
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)));
  }

  async function lerLista() {
    try {
      const previa = await interpretar.mutateAsync(texto);
      setLinhas(daPrevia(previa.linhas));
      setFeita(null);
      if (previa.linhas.length === 0) toast.info("Não encontrei nenhuma linha na lista");
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  function revisarEConfirmar() {
    const r = compraConfirmarSchema.safeParse({ motivo, fornecedorId: fornecedorId || null, textoOriginal: texto || null, itens });
    if (!r.success) {
      toast.error(r.error.issues[0]?.message ?? "Confira os dados");
      return;
    }
    setResumoAberto(true);
  }

  async function gravar() {
    const r = compraConfirmarSchema.safeParse({ motivo, fornecedorId: fornecedorId || null, textoOriginal: texto || null, itens });
    if (!r.success) {
      toast.error(r.error.issues[0]?.message ?? "Confira os dados");
      return;
    }
    try {
      const compra = await confirmar.mutateAsync(r.data);
      toast.success(`Entrada #${compra.numero} registrada`);
      setFeita(compra);
      setResumoAberto(false);
      setLinhas([]);
      setTexto("");
      setMotivo("");
      setFornecedorId("");
    } catch (e) {
      setResumoAberto(false);
      toast.error(mensagemDeErro(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Entrada rápida</h1>
        {ehDono ? (
          <Link href="/estoque/notas-fiscais" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 font-semibold active:bg-neutral-100">
            <FileText aria-hidden className="size-5" /> Por nota fiscal
          </Link>
        ) : null}
      </div>

      {feita && (
        <Cartao className="border-emerald-300 bg-emerald-50">
          <p className="font-semibold text-emerald-800">Entrada #{feita.numero} registrada: {feita.totalUnidades} unidades em {feita.qtdItens} produtos.</p>
          {feita.itens.some((i) => i.custoAnterior !== i.custoUnitario && i.custoUnitario !== null) && (
            <p className="mt-1 text-sm text-emerald-700">Custos atualizados: {feita.itens.filter((i) => i.custoUnitario !== null && i.custoAnterior !== i.custoUnitario).map((i) => i.produtoNome).join(", ")}.</p>
          )}
        </Cartao>
      )}

      <Cartao className="space-y-3">
        <Campo rotulo="Cole a lista de compras" dica="Uma linha por produto. Ex.: 4x 1757013 · 2 câmara de ar 14 · bateria moura 60A - 3">
          <Textarea rows={6} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={EXEMPLO} />
        </Campo>
        <div className="flex flex-wrap gap-2">
          <Botao onClick={lerLista} disabled={texto.trim().length === 0 || interpretar.isPending} className="flex-1 md:flex-none">
            <Wand2 className="size-5" /> {interpretar.isPending ? "Lendo…" : "Ler lista"}
          </Botao>
          {texto.length === 0 && (
            <Botao variante="secundario" onClick={() => setTexto(EXEMPLO)}><ClipboardPaste className="size-5" /> Usar exemplo</Botao>
          )}
        </div>
      </Cartao>

      {linhas.length > 0 && (
        <section className="space-y-3" aria-label="Prévia da entrada">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Confira antes de lançar</h2>
            {pend.semProduto > 0 && <Selo tom="perigo">{pend.semProduto} sem produto</Selo>}
            {pend.naoConferidas > 0 && <Selo tom="alerta">{pend.naoConferidas} para conferir</Selo>}
            {juntando > 0 && <Selo>{juntando} repetido(s) serão somados</Selo>}
          </div>

          {linhas.map((l) => (
            <CartaoLinha
              key={l.chave}
              linha={l}
              ehDono={ehDono}
              onChange={(m) => atualizar(l.chave, m)}
              onRemover={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}
            />
          ))}

          <Cartao className="space-y-3">
            <Campo rotulo="Fornecedor (opcional)">
              <Selecao
                titulo="Fornecedor"
                vazio="Sem fornecedor"
                opcoes={[{ valor: "", rotulo: "Sem fornecedor" }, ...(fornecedores ?? []).map((f) => ({ valor: f.id, rotulo: f.nome }))]}
                valor={fornecedorId}
                onMudar={setFornecedorId}
              />
            </Campo>
            <Campo rotulo="Motivo da entrada" dica="Obrigatório. Ex.: Compra do fornecedor X, reposição semanal">
              <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} />
            </Campo>
            <div className="flex items-center justify-between text-sm text-neutral-600">
              <span>{tot.produtos} produtos · {tot.unidades} unidades</span>
              {ehDono && <span className="font-semibold text-neutral-900">{formatarMoeda(tot.valor)}</span>}
            </div>
            <Botao className="w-full" disabled={!liberado || motivo.trim().length < 3 || confirmar.isPending} onClick={revisarEConfirmar}>
              <Check className="size-5" /> Revisar e lançar
            </Botao>
            {!liberado && <p className="text-center text-sm text-red-600">Resolva as linhas em destaque para lançar.</p>}
          </Cartao>
        </section>
      )}

      <section aria-label="Últimas entradas" className="space-y-2">
        <h2 className="text-lg font-semibold">Últimas entradas</h2>
        {(historico ?? []).length === 0 && <p className="text-sm text-neutral-500">Nenhuma entrada por lista ainda.</p>}
        {(historico ?? []).slice(0, 10).map((c) => (
          <Cartao key={c.id} className="flex items-center justify-between gap-3 !p-3">
            <div className="min-w-0">
              <p className="truncate font-medium">#{c.numero} · {c.motivo}</p>
              <p className="text-xs text-neutral-500">{formatarDataHora(c.criadoEm)} · {c.usuarioNome ?? "—"}{c.fornecedorNome ? ` · ${c.fornecedorNome}` : ""}</p>
            </div>
            <div className="shrink-0 text-right text-sm">
              <p className="font-semibold">{c.totalUnidades} un</p>
              {ehDono && c.valorTotal !== null && c.valorTotal > 0 && <p className="text-xs text-neutral-500">{formatarMoeda(c.valorTotal)}</p>}
            </div>
          </Cartao>
        ))}
      </section>

      <Folha aberta={resumoAberto} titulo="Confirmar entrada" onFechar={() => setResumoAberto(false)}>
        <div className="space-y-3">
          <p className="text-sm text-neutral-600">Motivo: <strong>{motivo.trim()}</strong></p>
          <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
            {itens.map((i) => {
              const nome = linhas.find((l) => l.produtoId === i.produtoId)?.produtoNome ?? i.produtoId;
              return (
                <li key={i.produtoId} className="flex justify-between gap-2 p-2 text-sm">
                  <span className="min-w-0 truncate">{nome}</span>
                  <span className="shrink-0 font-semibold">+{i.quantidade}{i.custoUnitario !== null ? ` · ${formatarMoeda(i.custoUnitario)}` : ""}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-sm">{tot.unidades} unidades em {tot.produtos} produtos.</p>
          <div className="flex gap-2">
            <Botao variante="secundario" className="flex-1" onClick={() => setResumoAberto(false)}>Voltar</Botao>
            <Botao className="flex-1" onClick={gravar} disabled={confirmar.isPending}>{confirmar.isPending ? "Lançando…" : "Lançar no estoque"}</Botao>
          </div>
        </div>
      </Folha>
    </div>
  );
}

function CartaoLinha({ linha: l, ehDono, onChange, onRemover }: { linha: LinhaEditavel; ehDono: boolean; onChange: (m: Partial<LinhaEditavel>) => void; onRemover: () => void }) {
  const [trocando, setTrocando] = useState(false);
  const semProduto = l.produtoId === null;
  const alerta = !semProduto && !l.conferida;

  function escolher(c: CandidatoProduto | Produto) {
    const id = "produtoId" in c ? c.produtoId : c.id;
    onChange({ produtoId: id, produtoNome: c.nome, saldo: c.saldo, custoAtual: c.custo, conferida: true });
    setTrocando(false);
  }

  return (
    <Cartao className={semProduto ? "border-red-300 bg-red-50" : alerta ? "border-amber-300 bg-amber-50" : ""}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs text-neutral-500">“{l.textoOriginal}”</p>
        <button onClick={onRemover} className="grid size-9 shrink-0 place-items-center rounded-lg text-neutral-500 active:bg-neutral-200" aria-label="Remover linha"><Trash2 className="size-5" /></button>
      </div>

      <div className="mt-1 flex items-center gap-2">
        {semProduto ? <AlertTriangle className="size-5 shrink-0 text-red-600" /> : alerta ? <AlertTriangle className="size-5 shrink-0 text-amber-600" /> : <Check className="size-5 shrink-0 text-emerald-600" />}
        <p className="min-w-0 flex-1 font-semibold">{l.produtoNome ?? "Produto não encontrado"}</p>
        <Botao variante="secundario" className="min-h-10 px-3 text-sm" onClick={() => setTrocando((v) => !v)}>{semProduto ? "Escolher" : "Trocar"}</Botao>
      </div>
      {l.saldo !== null && <p className="ml-7 text-xs text-neutral-500">Em estoque: {l.saldo}{l.custoAtual !== null && ehDono ? ` · custo ${formatarMoeda(l.custoAtual)}` : ""}</p>}

      {alerta && !trocando && (
        <Botao variante="secundario" className="mt-2 min-h-10 w-full text-sm" onClick={() => onChange({ conferida: true })}>É esse mesmo</Botao>
      )}
      {trocando && <SeletorProduto alternativas={l.alternativas} onEscolher={escolher} />}

      <div className={`mt-3 grid gap-2 ${ehDono ? "grid-cols-2" : "grid-cols-1"}`}>
        <Campo rotulo={l.quantidadeAssumida ? "Quantidade (assumi 1)" : "Quantidade"}>
          <Input type="number" inputMode="numeric" min={1} step={1} value={Number.isFinite(l.quantidade) ? l.quantidade : ""} onChange={(e) => onChange({ quantidade: e.target.value === "" ? Number.NaN : Number(e.target.value), quantidadeAssumida: false })} />
        </Campo>
        {ehDono && (
          <Campo rotulo="Custo unitário" dica={l.custoAtual !== null ? `Hoje: ${formatarMoeda(l.custoAtual)}` : "Sem custo cadastrado"}>
            <Input type="number" inputMode="decimal" min={0} step="0.01" placeholder="opcional" value={l.custoUnitario ?? ""} onChange={(e) => onChange({ custoUnitario: e.target.value === "" ? null : Number(e.target.value) })} />
          </Campo>
        )}
      </div>
    </Cartao>
  );
}

function SeletorProduto({ alternativas, onEscolher }: { alternativas: CandidatoProduto[]; onEscolher: (c: CandidatoProduto | Produto) => void }) {
  const [busca, setBusca] = useState("");
  const termo = busca.trim();
  const { data: achados } = useProdutos(termo ? { q: termo } : {});
  const lista: Array<CandidatoProduto | Produto> = termo ? (achados ?? []).slice(0, 8) : alternativas;

  return (
    <div className="mt-2 space-y-2 rounded-xl border bg-white p-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-neutral-400" />
        <Input className="pl-10" type="search" placeholder="Buscar outro produto" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
      </div>
      {lista.length === 0 && <p className="p-2 text-sm text-neutral-500">Nada encontrado. Cadastre o produto em Produtos e leia a lista de novo.</p>}
      <ul className="divide-y">
        {lista.map((c) => {
          const id = "produtoId" in c ? c.produtoId : c.id;
          return (
            <li key={id}>
              <button className="flex min-h-12 w-full items-center justify-between gap-2 px-2 text-left active:bg-neutral-100" onClick={() => onEscolher(c)}>
                <span className="min-w-0 truncate">{c.nome}</span>
                <span className="shrink-0 text-xs text-neutral-500">estoque {c.saldo}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
