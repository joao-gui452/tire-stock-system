"use client";

import { useRef, useState } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { AlertTriangle, Check, FileUp, Loader2 } from "lucide-react";
import { z } from "zod";
import { formatarCnpj, type Nota } from "@borracharia/shared";
import { Botao, Cartao } from "@/components/ui";
import { useEnviarNota } from "@/hooks/use-notas-fiscais";
import { mensagemDeErro } from "@/lib/api-client";
import { decodificarXml } from "@/lib/nota-fiscal";

interface Resultado { arquivo: string; nota?: Nota; erro?: string; notaId?: string | undefined }

const duplicadaSchema = z.object({ erro: z.object({ detalhes: z.object({ notaId: z.string().uuid() }) }) });
/** A recusa por nota repetida traz o id da nota que já existe. */
function notaExistente(e: unknown): string | undefined {
  const r = duplicadaSchema.safeParse(isAxiosError(e) ? e.response?.data : null);
  return r.success ? r.data.erro.detalhes.notaId : undefined;
}

/** Escolhe ou arrasta um ou mais XMLs. Um só e sem erro: abre direto a revisão. */
export function EnviarXml() {
  const router = useRouter();
  const enviar = useEnviarNota();
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [resultados, setResultados] = useState<Resultado[]>([]);

  async function processar(arquivos: File[]) {
    if (arquivos.length === 0 || enviando) return;
    setResultados([]);
    const feitos: Resultado[] = [];
    // Um de cada vez: a segunda nota do mesmo fornecedor já enxerga a primeira, e cada erro fica no seu arquivo.
    for (const arquivo of arquivos) {
      setEnviando(arquivo.name);
      try {
        feitos.push({ arquivo: arquivo.name, nota: await enviar.mutateAsync(decodificarXml(await arquivo.arrayBuffer())) });
      } catch (e) {
        feitos.push({ arquivo: arquivo.name, erro: mensagemDeErro(e), notaId: notaExistente(e) });
      }
      setResultados([...feitos]);
    }
    setEnviando(null);
    const unica = feitos.length === 1 ? feitos[0]?.nota : undefined;
    if (unica) router.push(`/estoque/notas-fiscais/${unica.id}`);
  }

  return (
    <div className="shrink-0 space-y-3">
      <div
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); void processar([...e.dataTransfer.files]); }}
      >
        <Cartao className={arrastando ? "border-marca bg-marca-claro" : ""}>
          <input
            ref={entrada} type="file" accept=".xml,text/xml,application/xml" multiple className="sr-only" tabIndex={-1} aria-label="Arquivos XML da nota fiscal"
            onChange={(e) => {
              const arquivos = [...(e.target.files ?? [])];
              e.target.value = ""; // permite escolher o mesmo arquivo de novo
              void processar(arquivos);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Botao onClick={() => entrada.current?.click()} disabled={enviando !== null} className="w-full sm:w-auto">
              {enviando ? <Loader2 aria-hidden className="size-5 animate-spin" /> : <FileUp aria-hidden className="size-5" />}
              {enviando ? "Lendo…" : "Enviar XML da nota"}
            </Botao>
            <p className="min-w-0 flex-1 basis-56 text-sm text-neutral-600">Use o arquivo .xml que o fornecedor manda por e-mail ou WhatsApp. O estoque só muda depois que você revisar e confirmar.</p>
          </div>
        </Cartao>
      </div>

      {resultados.length > 0 ? (
        <ul aria-live="polite" className="max-h-48 space-y-2 overflow-y-auto">
          {resultados.map((r, i) => (
            <li key={`${r.arquivo}-${i}`} className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${r.nota ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-300 bg-red-50 text-red-700"}`}>
              {r.nota ? <Check aria-hidden className="size-5 shrink-0" /> : <AlertTriangle aria-hidden className="size-5 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs">{r.arquivo}</p>
                <p className="font-medium">{r.nota ? `Nota ${r.nota.numero}, ${r.nota.emitenteNome} (${formatarCnpj(r.nota.emitenteCnpj)})` : r.erro}</p>
                {r.nota || r.notaId ? (
                  <Link href={`/estoque/notas-fiscais/${r.nota?.id ?? r.notaId}`} className="inline-flex min-h-11 items-center font-semibold underline">{r.nota ? "Revisar" : "Abrir a nota que já existe"}</Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
