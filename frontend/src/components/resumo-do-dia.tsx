"use client";

import Link from "next/link";
import { Bot } from "lucide-react";
import { Cartao, Selo } from "@/components/ui";
import { useAssistenteStatus, useResumoDiario } from "@/hooks/use-assistente";

const TOM = { INFO: "neutro", ATENCAO: "alerta", CRITICO: "perigo" } as const;
const ROTULO = { INFO: "Info", ATENCAO: "Atenção", CRITICO: "Crítico" } as const;

/** Card do início. Se o assistente estiver desligado ou o resumo falhar, some sem atrapalhar a tela. */
export function ResumoDoDia() {
  const status = useAssistenteStatus();
  const ligado = status.data?.ativo === true;
  const resumo = useResumoDiario(ligado);

  return (
    <Cartao className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-1 font-bold"><Bot className="size-5 text-marca" /> Resumo do dia</h2>
        <Link href="/assistente" className="flex min-h-12 items-center text-sm font-medium text-marca">Abrir assistente</Link>
      </div>
      {status.isLoading || (ligado && resumo.isLoading) ? <p className="text-neutral-500">Carregando…</p> : null}
      {status.data && !ligado ? <p className="text-sm text-neutral-500">O assistente está desligado{status.data.motivo ? `: ${status.data.motivo}` : "."}</p> : null}
      {resumo.isError ? <p className="text-sm text-neutral-500">Não foi possível gerar o resumo agora.</p> : null}
      {resumo.data ? (
        <>
          <p className="whitespace-pre-wrap text-sm text-neutral-700">{resumo.data.texto}</p>
          <ul className="space-y-1">
            {resumo.data.alertas.map((a) => (
              <li key={`${a.nivel}-${a.texto}`} className="flex items-start gap-2 text-sm"><Selo tom={TOM[a.nivel]}>{ROTULO[a.nivel]}</Selo><span>{a.texto}</span></li>
            ))}
          </ul>
        </>
      ) : null}
    </Cartao>
  );
}
