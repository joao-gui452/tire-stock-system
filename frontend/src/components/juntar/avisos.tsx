"use client";

import { useState, type FormEvent } from "react";
import { Combine, Undo2 } from "lucide-react";
import { toast } from "sonner";
import type { JuncaoProduto, Produto } from "@borracharia/shared";
import Link from "@/components/link";
import { Botao, Campo, Cartao, Folha, Input, Textarea } from "@/components/ui";
import { useDesfazerJuncao } from "@/hooks/use-juncao";
import { mensagemDeErro } from "@/lib/api-client";
import { montarDesfazer, unidades, type ErrosDesfazer, type FormDesfazer } from "@/lib/juncao";
import { formatarData } from "@/lib/utils";

const LINK = "font-semibold text-marca-escuro underline underline-offset-2";

/** No produto que ficou: quem foi juntado a ele. */
export function CadastrosRecebidos({ recebidos }: { recebidos: JuncaoProduto["recebidos"] }) {
  if (recebidos.length === 0) return null;
  return (
    <Cartao className="shadow-none">
      <h2 className="font-semibold">Cadastros juntados a este</h2>
      <ul className="mt-1 divide-y divide-neutral-200 text-sm">
        {recebidos.map((r) => (
          <li key={r.id}>
            <Link href={`/produtos/${r.id}`} className="flex min-h-11 flex-wrap items-center gap-x-2 py-1.5"><span className={LINK}>{r.nome}</span>{r.fator > 1 ? <span className="text-neutral-600">1 vale {r.fator}</span> : null}</Link>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

/** No produto que saiu: para onde foi e como desfazer. */
export function AvisoJuntado({ produto, destino, ehDono }: { produto: Produto; destino: NonNullable<JuncaoProduto["destino"]>; ehDono: boolean }) {
  const [aberta, setAberta] = useState(false);
  return (
    <Cartao className="space-y-3 shadow-none">
      <div className="flex gap-3">
        <Combine aria-hidden className="mt-0.5 size-5 shrink-0 text-neutral-600" />
        <div className="min-w-0 space-y-1">
          <p className="break-words font-semibold">Este cadastro foi juntado a <Link href={`/produtos/${destino.id}`} className={LINK}>{destino.nome}</Link></p>
          <p className="text-sm text-neutral-600">Desde {formatarData(destino.juntadoEm)}. Estoque, vendas e compras contam lá{destino.fator > 1 ? `, e 1 deste vale ${destino.fator} de lá` : ""}. O histórico abaixo é o de antes.</p>
        </div>
      </div>
      {ehDono ? <Botao variante="secundario" className="min-h-11 w-full text-sm sm:w-auto" onClick={() => setAberta(true)}><Undo2 aria-hidden className="size-4" /> Desfazer a junção</Botao> : null}
      <Folha aberta={aberta} titulo="Desfazer a junção" onFechar={() => setAberta(false)}>
        <Desfazer produto={produto} destino={destino} onPronto={() => setAberta(false)} />
      </Folha>
    </Cartao>
  );
}

function Desfazer({ produto, destino, onPronto }: { produto: Produto; destino: NonNullable<JuncaoProduto["destino"]>; onPronto: () => void }) {
  const desfazer = useDesfazerJuncao(produto.id);
  const [form, setForm] = useState<FormDesfazer>({ fica: "", sai: "", motivo: "" });
  const [erros, setErros] = useState<ErrosDesfazer>({});
  /** Estoque na tela quando a contagem começou: o servidor recusa se mudou. */
  const [visto, setVisto] = useState(destino.saldo);
  const mudou = visto !== destino.saldo;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // a Folha é um portal
    if (mudou) {
      setVisto(destino.saldo);
      setForm((f) => ({ ...f, fica: "", sai: "" }));
      return;
    }
    const r = montarDesfazer(form, visto);
    if ("erros" in r) { setErros(r.erros); return; }
    setErros({});
    try {
      const { avisos } = await desfazer.mutateAsync(r.pedido);
      toast.success(`"${destino.nomeOriginal}" voltou a ser um cadastro separado`);
      for (const a of avisos) toast.warning(a, { duration: 10_000 });
      onPronto();
    } catch (err) {
      toast.error(mensagemDeErro(err));
    }
  }

  return (
    <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4 pb-2">
      <ul className="list-disc space-y-1.5 pl-5 text-sm">
        <li className="break-words">&quot;{destino.nomeOriginal}&quot; volta a aparecer na venda e na entrada, com as vendas que eram dele.</li>
        <li className="break-words">O que foi vendido ou comprado depois da junção continua em &quot;{destino.nome}&quot;.</li>
        <li>O preço volta ao de antes, se mudou ao juntar e ninguém mexeu depois.</li>
        <li>O estoque dos dois passa a ser o que você contar agora.</li>
      </ul>
      <Campo rotulo={`Quantas de "${destino.nomeOriginal}" há na prateleira?`} erro={erros.sai}>
        <Input inputMode="numeric" autoComplete="off" value={form.sai} onChange={(e) => setForm({ ...form, sai: e.target.value })} />
      </Campo>
      <Campo rotulo={`Quantas de "${destino.nome}" há na prateleira?`} erro={erros.fica} dica={`No sistema, só para comparar: ${unidades(destino.saldo)} dos dois juntos.`}>
        <Input inputMode="numeric" autoComplete="off" value={form.fica} onChange={(e) => setForm({ ...form, fica: e.target.value })} />
      </Campo>
      <Campo rotulo="Motivo" erro={erros.motivo} dica="Obrigatório. Ex.: eram produtos diferentes.">
        <Textarea rows={2} maxLength={300} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
      </Campo>
      {mudou ? <p role="alert" className="text-sm font-medium text-red-600">O estoque mudou enquanto você preenchia. Conte os dois de novo.</p> : null}
      <Botao type="submit" className="w-full" disabled={desfazer.isPending}>{desfazer.isPending ? "Desfazendo…" : mudou ? "Contar de novo" : "Desfazer a junção"}</Botao>
    </form>
  );
}
