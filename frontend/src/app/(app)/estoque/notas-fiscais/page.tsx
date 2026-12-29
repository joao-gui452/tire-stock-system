"use client";

import { Carregando } from "@/components/ui";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import type { NotaResumo } from "@borracharia/shared";
import { EnviarXml } from "@/components/nota-fiscal/enviar-xml";
import { SeloStatusNota } from "@/components/nota-fiscal/selos";
import { TabelaPlanilha, type Coluna } from "@/components/tabela-planilha";
import { useNotas } from "@/hooks/use-notas-fiscais";
import { ROTULO_STATUS_NOTA } from "@/lib/nota-fiscal";
import { formatarData } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const href = (n: NotaResumo): string => `/estoque/notas-fiscais/${n.id}`;

const COLUNAS: Array<Coluna<NotaResumo>> = [
  {
    chave: "numero", rotulo: "Nota", tipo: "texto", valor: (n) => String(n.numero), ordem: (n) => n.numero,
    render: (n) => <Link href={href(n)} className="flex min-h-11 items-center font-medium text-neutral-900 underline-offset-2 hover:underline">{n.numero}</Link>,
  },
  { chave: "status", rotulo: "Situação", tipo: "texto", valor: (n) => ROTULO_STATUS_NOTA[n.status], render: (n) => <SeloStatusNota status={n.status} /> },
  { chave: "fornecedor", rotulo: "Fornecedor", tipo: "texto", longa: true, valor: (n) => n.emitenteNome },
  { chave: "emissao", rotulo: "Emissão", tipo: "texto", valor: (n) => formatarData(n.emitidaEm), ordem: (n) => Date.parse(n.emitidaEm) },
  { chave: "valor", rotulo: "Valor", tipo: "moeda", valor: (n) => n.valorTotal },
  { chave: "itens", rotulo: "Itens", tipo: "numero", valor: (n) => n.qtdItens },
  { chave: "enviada", rotulo: "Enviada em", tipo: "texto", valor: (n) => formatarData(n.criadoEm), ordem: (n) => Date.parse(n.criadoEm) },
  { chave: "lancada", rotulo: "Lançada em", tipo: "texto", valor: (n) => (n.status === "CONFIRMADA" && n.finalizadaEm ? formatarData(n.finalizadaEm) : null), ordem: (n) => (n.status === "CONFIRMADA" && n.finalizadaEm ? Date.parse(n.finalizadaEm) : null) },
  { chave: "por", rotulo: "Por", tipo: "texto", valor: (n) => n.finalizadaPor ?? n.usuarioNome },
];

export default function NotasFiscaisPage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const router = useRouter();
  const { data, isLoading, isError } = useNotas(dono);

  if (!dono) return <p className="py-8 text-center text-neutral-500">Apenas o dono lança e consulta notas fiscais.</p>;

  return (
    <div data-tela-larga className="flex h-[calc(100dvh-6.75rem-env(safe-area-inset-bottom))] min-h-[34rem] flex-col gap-3 md:h-[calc(100dvh-4rem)]">
      <h1 className="shrink-0 text-xl font-bold">Notas fiscais</h1>
      <EnviarXml />
      {isLoading ? <Carregando linhas={5} /> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar as notas.</p> : null}
      {data ? (
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <TabelaPlanilha
            linhas={data} colunas={COLUNAS} chaveLinha={(n) => n.id} itens={{ singular: "nota", plural: "notas" }}
            vazio={data.length === 0 ? "Nenhuma nota ainda. Envie o primeiro XML." : "Nenhuma nota com esses filtros."}
            aoTocarLinha={(n) => router.push(href(n))}
          />
        </div>
      ) : null}
    </div>
  );
}
