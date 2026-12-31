"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { JuncaoProduto, JuntarProdutos, Produto } from "@borracharia/shared";
import { Botao, Campo, Cartao, Folha, Input, Textarea } from "@/components/ui";
import { useJuntarProdutos } from "@/hooks/use-juncao";
import { mensagemDeErro } from "@/lib/api-client";
import { descreverJuncao, FATORES, FORM_JUNCAO, lerFatorJuncao, montarJuncao, precoConvertido, unidades, type ErrosJuncao, type FormJuncao } from "@/lib/juncao";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

export interface Lado { produto: Produto; juncao: JuncaoProduto }

const OPCAO = "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-marca";
const marcada = (sim: boolean) => (sim ? "border-marca bg-marca-claro" : "border-neutral-300 bg-white");
const RADIO = "size-5 shrink-0 accent-emerald-700 outline-none";
const ROTULO_FATOR = { "1": "1 por 1", "12": "Caixa com 12", "24": "Caixa com 24", outro: "Outra quantidade" } as const;

export function FormularioJuntar({ a, b }: { a: Lado; b: Lado }) {
  const router = useRouter();
  const juntar = useJuntarProdutos();
  const [ficaId, setFicaId] = useState(a.produto.id);
  const [form, setForm] = useState<FormJuncao>(FORM_JUNCAO);
  /** Estoque que estava na tela quando a contagem foi digitada: se mudar, a contagem não vale mais. */
  const [visto, setVisto] = useState<JuntarProdutos["estoqueVisto"] | null>(null);
  const [erros, setErros] = useState<ErrosJuncao>({});
  const [confirmando, setConfirmando] = useState(false);
  const [pedido, setPedido] = useState<JuntarProdutos | null>(null);

  const [fica, sai] = a.produto.id === ficaId ? [a.produto, b.produto] : [b.produto, a.produto];
  const fator = lerFatorJuncao(form);
  /** Mexeu num campo: o erro dele some até a próxima conferência. */
  function mudar(p: Partial<FormJuncao>) {
    setForm((f) => ({ ...f, ...p }));
    setErros((e) => Object.fromEntries(Object.entries(e).filter(([campo]) => !(campo in p) && !(campo === "fator" && "outroFator" in p) && !(campo === "preco" && "outroPreco" in p))));
  }
  const estoqueMudou = visto !== null && (visto.fica !== fica.saldo || visto.sai !== sai.saldo);
  const precoDoOutro = precoConvertido(sai.precoTabela, fator ?? 1);

  function escolherFica(id: string) {
    if (id === ficaId) return;
    setFicaId(id);
    // A contagem é na unidade do que fica, e o preço "do outro" passa a ser do outro lado.
    mudar({ contada: "", preco: "fica", outroPreco: "" });
    setVisto(null);
  }

  function conferir(e: FormEvent) {
    e.preventDefault();
    if (estoqueMudou) {
      mudar({ contada: "" });
      setErros({ contada: "O estoque mudou depois que você digitou. Conte de novo." });
      setVisto(null);
      return;
    }
    const r = montarJuncao(form, fica, sai, visto ?? { fica: fica.saldo, sai: sai.saldo });
    if ("erros" in r) {
      setErros(r.erros);
      toast.error("Confira os campos em vermelho");
      return;
    }
    setErros({});
    setPedido(r.pedido);
    setConfirmando(true);
  }

  async function confirmar() {
    if (!pedido) return;
    try {
      await juntar.mutateAsync({ ficaId: fica.id, pedido });
      toast.success("Cadastros juntados");
      router.push(`/produtos/${fica.id}`);
    } catch (e) {
      toast.error(mensagemDeErro(e));
      setConfirmando(false);
    }
  }

  return (
    <form onSubmit={conferir} noValidate className="w-full max-w-3xl space-y-4">
      <Secao titulo="Qual cadastro fica?" dica="O outro sai de uso, mas o histórico dele continua guardado.">
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {[a, b].map((l) => <CartaoLado key={l.produto.id} lado={l} fica={l.produto.id === ficaId} onEscolher={() => escolherFica(l.produto.id)} />)}
        </div>
      </Secao>

      <Secao titulo={`1 de "${sai.nome}" são quantas de "${fica.nome}"?`} dica="Se os dois contam a mesma coisa, é 1 por 1. Se um conta a caixa e o outro a garrafa, quem fica é o da garrafa, e aqui vai quantas vêm na caixa." erro={erros.fator}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FATORES.map((f) => (
            <label key={f} className={cn(OPCAO, marcada(form.fator === f))}>
              <input type="radio" name="fator" className={RADIO} checked={form.fator === f} onChange={() => mudar({ fator: f })} />
              {ROTULO_FATOR[f]}
            </label>
          ))}
        </div>
        {form.fator === "outro" ? (
          <Campo rotulo="Quantas vêm em cada uma?"><Input inputMode="numeric" autoComplete="off" value={form.outroFator} onChange={(e) => mudar({ outroFator: e.target.value })} /></Campo>
        ) : null}
        {fator !== null && fator > 1 ? <p className="text-sm text-neutral-600">Cada unidade vendida de &quot;{sai.nome}&quot; vai contar como {unidades(fator)} de &quot;{fica.nome}&quot;.</p> : null}
      </Secao>

      <Secao titulo="Quantas há na prateleira?" dica={`Conte tudo e escreva o total em unidades de "${fica.nome}". Não some os dois estoques: se o mesmo item foi lançado nos dois cadastros, a soma dá errado.`} erro={erros.contada}>
        <Input
          aria-label="Quantidade contada" inputMode="numeric" autoComplete="off" className="sm:max-w-xs" value={form.contada}
          onChange={(e) => { mudar({ contada: e.target.value }); setVisto({ fica: fica.saldo, sai: sai.saldo }); }}
        />
        <p className="text-sm text-neutral-600">No sistema, só para comparar: {fica.saldo} em &quot;{fica.nome}&quot; e {sai.saldo} em &quot;{sai.nome}&quot;.</p>
        {estoqueMudou && !erros.contada ? <p role="alert" className="text-sm font-medium text-red-600">O estoque mudou depois que você digitou. Conte de novo.</p> : null}
      </Secao>

      <Secao titulo="Qual preço vale?" erro={erros.preco}>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className={cn(OPCAO, marcada(form.preco === "fica"))}>
            <input type="radio" name="preco" className={RADIO} checked={form.preco === "fica"} onChange={() => mudar({ preco: "fica" })} />
            <span>{fica.precoTabela === null ? "Continua sem preço" : <>Continua <b>{formatarMoeda(fica.precoTabela)}</b></>}</span>
          </label>
          {precoDoOutro === null ? null : (
            <label className={cn(OPCAO, marcada(form.preco === "sai"))}>
              <input type="radio" name="preco" className={RADIO} checked={form.preco === "sai"} onChange={() => mudar({ preco: "sai" })} />
              <span>O do outro: <b>{formatarMoeda(precoDoOutro)}</b>{fator !== null && fator > 1 ? <span className="block text-xs text-neutral-600">{formatarMoeda(sai.precoTabela)} dividido por {fator}</span> : null}</span>
            </label>
          )}
          <label className={cn(OPCAO, marcada(form.preco === "outro"))}>
            <input type="radio" name="preco" className={RADIO} checked={form.preco === "outro"} onChange={() => mudar({ preco: "outro" })} />
            Outro preço
          </label>
        </div>
        {form.preco === "outro" ? <Campo rotulo="Preço (R$)"><Input inputMode="decimal" autoComplete="off" className="sm:max-w-xs" value={form.outroPreco} onChange={(e) => mudar({ outroPreco: e.target.value })} /></Campo> : null}
      </Secao>

      <Secao titulo="Motivo" erro={erros.motivo}>
        <Textarea aria-label="Motivo" rows={2} maxLength={300} placeholder="Ex.: é o mesmo pneu, cadastrado duas vezes" value={form.motivo} onChange={(e) => mudar({ motivo: e.target.value })} />
      </Secao>

      <Botao type="submit" className="w-full">Conferir antes de juntar</Botao>

      <Folha aberta={confirmando} titulo="Confira o que vai acontecer" onFechar={() => setConfirmando(false)}>
        {pedido ? (
          <div className="space-y-4 pb-2">
            <ul className="list-disc space-y-2 pl-5 text-sm">
              {descreverJuncao(pedido, fica, sai).map((frase) => <li key={frase} className="break-words">{frase}</li>)}
            </ul>
            <div className="grid gap-2 sm:grid-cols-2">
              <Botao variante="secundario" onClick={() => setConfirmando(false)}>Voltar e corrigir</Botao>
              <Botao disabled={juntar.isPending} onClick={() => void confirmar()}>{juntar.isPending ? "Juntando…" : "Juntar agora"}</Botao>
            </div>
          </div>
        ) : null}
      </Folha>
    </form>
  );
}

function Secao({ titulo, dica, erro, children }: { titulo: string; dica?: string; erro?: string | undefined; children: ReactNode }) {
  return (
    <Cartao className="shadow-none">
      <fieldset className="min-w-0 space-y-3">
        <legend className="float-left mb-1 w-full break-words font-semibold">{titulo}</legend>
        {dica ? <p className="clear-both text-sm text-neutral-600">{dica}</p> : <div className="clear-both" />}
        {children}
        {erro ? <p role="alert" className="text-sm font-medium text-red-600">{erro}</p> : null}
      </fieldset>
    </Cartao>
  );
}

function CartaoLado({ lado: { produto: p, juncao }, fica, onEscolher }: { lado: Lado; fica: boolean; onEscolher: () => void }) {
  const dados = [
    ["Estoque", String(p.saldo)],
    ["Preço", p.precoTabela === null ? "Sem preço" : formatarMoeda(p.precoTabela)],
    ["Custo", p.custo === null ? "Sem custo" : formatarMoeda(p.custo)],
    ["Última venda", juncao.ultimaVendaEm ? formatarData(juncao.ultimaVendaEm) : "Nunca vendeu"],
    ["Categoria", p.categoria],
    ...(p.codigo ? [["Código", p.codigo]] : []),
  ];
  return (
    <label className={cn("flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-marca", marcada(fica))}>
      <span className="flex items-center gap-2 text-sm font-semibold">
        <input type="radio" name="fica" className={RADIO} checked={fica} onChange={onEscolher} aria-label={`Fica: ${p.nome}`} />
        {fica ? "Fica" : "Sai"}
      </span>
      <span className="break-words font-medium leading-snug">{p.nome}</span>
      <dl className="mt-auto space-y-1.5 text-sm">
        {dados.map(([rotulo, texto]) => (
          <div key={rotulo} className="sm:flex sm:justify-between sm:gap-2">
            <dt className="text-xs text-neutral-600 sm:text-sm">{rotulo}</dt>
            <dd className="break-words font-semibold tabular-nums">{texto}</dd>
          </div>
        ))}
      </dl>
    </label>
  );
}
