"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Camera, Send, X } from "lucide-react";
import type { Proposta } from "@borracharia/shared";
import { Botao, Cartao, Textarea } from "@/components/ui";
import { PropostaCard } from "@/components/proposta-card";
import { useAssistenteStatus, useEnviarMensagem } from "@/hooks/use-assistente";
import { mensagemDeErro } from "@/lib/api-client";
import { SUGESTOES_RAPIDAS, fracaoGasto, podeEnviar } from "@/lib/assistente-logica";
import { comprimirImagem, type ImagemComprimida } from "@/lib/imagem";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

interface Mensagem {
  id: string;
  autor: "usuario" | "assistente" | "erro";
  texto: string;
  previewUrl?: string | undefined;
  propostas?: Proposta[];
}

export default function AssistentePage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const status = useAssistenteStatus();
  const enviar = useEnviarMensagem();
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [conversaId, setConversaId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [imagem, setImagem] = useState<ImagemComprimida | null>(null);
  const [erroImagem, setErroImagem] = useState<string | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  const desligado = status.data?.ativo === false;
  const limiteAtingido = status.data ? status.data.limiteDiarioUsd > 0 && status.data.gastoHojeUsd >= status.data.limiteDiarioUsd : false;
  const bloqueado = desligado || limiteAtingido;

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensagens, enviar.isPending]);

  async function escolherArquivo(arquivo: File | undefined) {
    setErroImagem(null);
    if (!arquivo) return;
    try {
      setImagem(await comprimirImagem(arquivo));
    } catch (e) {
      setErroImagem(e instanceof Error ? e.message : "Não foi possível usar essa imagem");
    }
  }

  async function mandar(conteudo: string) {
    if (!podeEnviar(conteudo, enviar.isPending) || bloqueado) return;
    const anexo = imagem;
    setMensagens((m) => [...m, { id: crypto.randomUUID(), autor: "usuario", texto: conteudo.trim(), previewUrl: anexo?.previewUrl }]);
    setTexto("");
    setImagem(null);
    try {
      const r = await enviar.mutateAsync({ conversaId, texto: conteudo, imagemBase64: anexo?.base64 ?? null, imagemTipo: anexo?.tipo ?? null });
      setConversaId(r.conversaId);
      setMensagens((m) => [...m, { id: crypto.randomUUID(), autor: "assistente", texto: r.resposta, propostas: r.propostas }]);
    } catch (e) {
      setMensagens((m) => [...m, { id: crypto.randomUUID(), autor: "erro", texto: mensagemDeErro(e) }]);
    }
  }

  return (
    <div className="flex flex-col gap-3 pb-28">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Bot className="size-7 text-marca" /> Assistente</h1>
        {dono && status.data?.ativo ? (
          <p className={cn("text-xs", fracaoGasto(status.data.gastoHojeUsd, status.data.limiteDiarioUsd) >= 0.8 ? "font-semibold text-amber-700" : "text-neutral-500")}>
            Hoje: US$ {status.data.gastoHojeUsd.toFixed(2)} de {status.data.limiteDiarioUsd.toFixed(2)}
          </p>
        ) : null}
      </div>

      {desligado ? (
        <Cartao className="border-amber-300 bg-amber-50">
          <p className="font-semibold text-amber-900">O assistente está desligado</p>
          <p className="text-sm text-amber-800">{status.data?.motivo ?? "Ele ainda não foi configurado."} O resto do sistema continua funcionando normalmente.</p>
        </Cartao>
      ) : null}
      {limiteAtingido && !desligado ? (
        <Cartao className="border-amber-300 bg-amber-50">
          <p className="font-semibold text-amber-900">Limite de gasto de hoje atingido</p>
          <p className="text-sm text-amber-800">O assistente volta amanhã. Você pode continuar usando o sistema normalmente.</p>
        </Cartao>
      ) : null}
      {status.isError ? <p className="text-sm text-neutral-500">Não foi possível verificar o estado do assistente.</p> : null}

      {mensagens.length === 0 ? (
        <Cartao className="space-y-3">
          <p className="text-neutral-700">Pergunte sobre estoque, vendas e margens, ou mande a foto de uma nota de compra. Eu só proponho: nada muda sem o seu toque em Confirmar.</p>
          <div className="flex flex-wrap gap-2">
            {SUGESTOES_RAPIDAS.map((s) => (
              <button key={s} disabled={bloqueado} onClick={() => mandar(s)} className="min-h-12 rounded-full border border-marca/40 bg-white px-4 text-sm font-medium text-marca-escuro active:bg-marca-claro disabled:opacity-50">{s}</button>
            ))}
          </div>
        </Cartao>
      ) : null}

      <ul className="space-y-3" aria-live="polite">
        {mensagens.map((m) => (
          <li key={m.id} className={cn("flex flex-col gap-2", m.autor === "usuario" ? "items-end" : "items-start")}>
            <div className={cn("max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-2", m.autor === "usuario" ? "bg-marca text-white" : m.autor === "erro" ? "bg-red-50 text-red-800" : "bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200")}>
              {m.previewUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.previewUrl} alt="Foto enviada" className="mb-2 max-h-48 rounded-lg" /> : null}
              {m.texto}
            </div>
            {m.propostas?.map((p) => <div key={p.id} className="w-full max-w-md"><PropostaCard proposta={p} /></div>)}
          </li>
        ))}
        {enviar.isPending ? <li className="text-sm text-neutral-500">Assistente digitando…</li> : null}
      </ul>
      <div ref={fimRef} />

      {/* Compositor fixo acima da navegação do celular */}
      <form
        onSubmit={(e) => { e.preventDefault(); void mandar(texto); }}
        className="barra-fixa fixed inset-x-0 bottom-[var(--nav-h,4.25rem)] z-30 border-t border-neutral-200 bg-white p-2 md:bottom-0 md:left-60"
      >
        {imagem ? (
          <div className="mb-2 flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imagem.previewUrl} alt="Foto anexada" className="h-14 rounded-lg" />
            <button type="button" aria-label="Remover foto" onClick={() => setImagem(null)} className="grid size-12 place-items-center rounded-full active:bg-neutral-100"><X className="size-5" /></button>
          </div>
        ) : null}
        {erroImagem ? <p role="alert" className="mb-1 text-sm text-red-700">{erroImagem}</p> : null}
        <div className="mx-auto flex max-w-5xl items-end gap-2">
          <input ref={arquivoRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void escolherArquivo(e.target.files?.[0]); e.target.value = ""; }} />
          <Botao variante="secundario" aria-label="Anexar foto" disabled={bloqueado} onClick={() => arquivoRef.current?.click()} className="size-12 shrink-0 px-0"><Camera className="size-6" /></Botao>
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={1}
            maxLength={4000}
            placeholder={bloqueado ? "Assistente indisponível" : "Escreva sua mensagem…"}
            disabled={bloqueado}
            className="max-h-32 min-h-12 flex-1 resize-none py-3"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) { e.preventDefault(); void mandar(texto); } }}
          />
          <Botao type="submit" aria-label="Enviar" disabled={bloqueado || !podeEnviar(texto, enviar.isPending)} className="size-12 shrink-0 px-0"><Send className="size-5" /></Botao>
        </div>
      </form>
    </div>
  );
}
