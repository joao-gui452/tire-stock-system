"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { MOTIVO_MAX_CHARS, motivoSchema, produtoLoteDetalhesSchema } from "@borracharia/shared";
import { Botao, Folha, Input } from "@/components/ui";
import { useAtualizarProdutosEmLote } from "@/hooks/use-produtos";
import { detalhesDoErro, mensagemDeErro } from "@/lib/api-client";
import { montarLote, resumirPendencias, type Problema } from "@/lib/edicao-produtos";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { usePendencias } from "@/store/pendencias-store";

/** Telas que mostram a barra: ir de uma para a outra não perde nada, então não pede confirmação. */
const TELAS = new Set(["/produtos", "/produtos/incompletos"]);

const alterados = (n: number): string => (n === 1 ? "1 produto alterado" : `${n} produtos alterados`);

/** Barra fixa das alterações feitas na tabela: um motivo para todas, salvar ou desfazer. Some quando não há nada pendente. */
export function BarraPendencias() {
  const { pendencias, motivo, definirMotivo, descartar, restaurar, marcarRecusas, resolverConflitos, salvas } = usePendencias();
  const salvar = useAtualizarProdutosEmLote();
  const { produtos, erros, conflitos } = useMemo(() => resumirPendencias(pendencias), [pendencias]);
  const motivoLido = motivoSchema.safeParse(motivo);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!motivoLido.success || erros.length > 0 || conflitos.length > 0 || salvar.isPending) return;
    const enviadas = pendencias;
    try {
      const { atualizados } = await salvar.mutateAsync(montarLote(enviadas, motivoLido.data));
      salvas(enviadas);
      toast.success(atualizados === 1 ? "1 produto salvo" : `${atualizados} produtos salvos`);
    } catch (erro) {
      const detalhes = detalhesDoErro(erro, produtoLoteDetalhesSchema);
      if (detalhes) marcarRecusas(detalhes);
      toast.error(mensagemDeErro(erro));
    }
  }

  function desfazer() {
    const antes = pendencias;
    descartar();
    toast(produtos === 1 ? "Alteração desfeita" : `Alterações de ${produtos} produtos desfeitas`, { action: { label: "Trazer de volta", onClick: () => restaurar(antes) } });
  }

  if (produtos === 0) return null;
  return (
    <>
      {/* No celular a barra flutua sobre a lista: este espaço deixa o último cartão alcançável. */}
      <div aria-hidden className="h-44 md:hidden" />
      <form
        onSubmit={(e) => void enviar(e)}
        aria-label="Alterações por salvar"
        className="max-md:barra-fixa fixed inset-x-0 bottom-[calc(4.5rem+1px+env(safe-area-inset-bottom))] z-20 space-y-2 border-t border-neutral-300 bg-white px-4 py-3 shadow-[0_-4px_16px_rgb(var(--cor-veu)/0.12)] md:static md:shrink-0 md:shadow-none"
      >
        {conflitos.length > 0 ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700">
            <span className="min-w-0 flex-1 basis-60">Nada foi salvo. <TextoDoProblema problemas={conflitos} /></span>
            <Botao variante="secundario" className="min-h-11 text-sm" onClick={() => resolverConflitos("sistema")}>Usar os do sistema</Botao>
            <Botao variante="secundario" className="min-h-11 text-sm" onClick={() => resolverConflitos("meus")}>Manter os meus</Botao>
          </div>
        ) : null}
        {erros.length > 0 ? <p role="alert" className="text-sm text-red-700"><TextoDoProblema problemas={erros} /></p> : null}
        <div className="flex flex-wrap items-center gap-2 md:flex-nowrap md:gap-3">
          <p aria-live="polite" className="w-full shrink-0 font-semibold md:w-auto">{alterados(produtos)}</p>
          <label className="flex w-full min-w-0 items-center gap-2 md:max-w-xl md:flex-1">
            <span className="text-sm text-neutral-600">Motivo</span>
            <Input value={motivo} maxLength={MOTIVO_MAX_CHARS} onChange={(e) => definirMotivo(e.target.value)} aria-invalid={!motivoLido.success} className={cn("min-h-11", !motivoLido.success && "border-red-600")} />
          </label>
          <div className="flex w-full shrink-0 gap-2 md:ml-auto md:w-auto">
            <Botao variante="secundario" className="min-h-11 flex-1 md:flex-none" disabled={salvar.isPending} onClick={desfazer}>Desfazer</Botao>
            <Botao type="submit" className="min-h-11 flex-1 md:flex-none" disabled={!motivoLido.success || erros.length > 0 || conflitos.length > 0 || salvar.isPending}>{salvar.isPending ? "Salvando…" : "Salvar"}</Botao>
          </div>
        </div>
        {motivoLido.success ? null : <p className="text-sm text-red-700">{motivoLido.error.issues[0]?.message}</p>}
      </form>
      <AvisoAoSair produtos={produtos} />
    </>
  );
}

/** O primeiro problema por extenso (a célula pode estar em outra aba) e quantos mais há. */
function TextoDoProblema({ problemas }: { problemas: readonly Problema[] }) {
  const [p] = problemas;
  if (!p) return null;
  return <><strong className="font-semibold">{p.produto}, {p.rotulo}:</strong> {p.mensagem}{problemas.length > 1 ? ` (e mais ${problemas.length - 1})` : ""}</>;
}

/**
 * Sair com alterações pendentes: fechar ou recarregar usa o aviso do navegador; clicar num link pergunta aqui.
 * O botão Voltar do navegador não pode ser impedido com segurança: aí as alterações ficam guardadas (`LembreteAoSair`).
 */
function AvisoAoSair({ produtos }: { produtos: number }) {
  const router = useRouter();
  const [destino, setDestino] = useState<string | null>(null);

  useEffect(() => {
    const aoDescarregar = (e: BeforeUnloadEvent) => e.preventDefault();
    const aoClicar = (e: MouseEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // abre em outra aba: nada se perde
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== window.location.origin || TELAS.has(link.pathname)) return;
      e.preventDefault(); // o Link do Next respeita e não navega
      setDestino(link.pathname + link.search);
    };
    window.addEventListener("beforeunload", aoDescarregar);
    document.addEventListener("click", aoClicar, true);
    return () => {
      window.removeEventListener("beforeunload", aoDescarregar);
      document.removeEventListener("click", aoClicar, true);
    };
  }, []);

  return (
    <Folha aberta={destino !== null} titulo="Sair sem salvar?" onFechar={() => setDestino(null)}>
      <div className="space-y-4 pb-4">
        <p>{alterados(produtos)} e ainda não {produtos === 1 ? "salvo" : "salvos"}. Se sair agora, o que você digitou se perde.</p>
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Botao className="flex-1" onClick={() => setDestino(null)}>Continuar editando</Botao>
          <Botao variante="secundario" className="flex-1" onClick={() => {
            if (destino === null) return;
            usePendencias.getState().descartar();
            router.push(destino);
          }}>Sair e descartar</Botao>
        </div>
      </div>
    </Folha>
  );
}

/** Saiu pelo botão Voltar com alterações pendentes: elas continuam guardadas, e um aviso leva de volta. */
export function LembreteAoSair() {
  const router = useRouter();
  const pathname = usePathname();
  const autenticado = useAuthStore((s) => s.status === "autenticado");
  const naLista = TELAS.has(pathname);
  const produtos = usePendencias((s) => Object.keys(s.pendencias).length);
  const lembrar = autenticado && !naLista && produtos > 0;

  useEffect(() => {
    if (!lembrar) return;
    const id = toast.warning(`${alterados(totalPendente())} e ainda sem salvar`, {
      duration: Infinity,
      action: { label: "Voltar aos produtos", onClick: () => router.push("/produtos") },
    });
    return () => { toast.dismiss(id); };
  }, [lembrar, router]);
  return null;
}

const totalPendente = (): number => Object.keys(usePendencias.getState().pendencias).length;
