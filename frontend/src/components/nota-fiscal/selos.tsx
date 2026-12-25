import { AlertTriangle, Ban, Check, Clock, HelpCircle, PackagePlus, type LucideIcon } from "lucide-react";
import type { StatusNota } from "@borracharia/shared";
import { Selo } from "@/components/ui";
import { ROTULO_SITUACAO, ROTULO_STATUS_NOTA, type SituacaoItem } from "@/lib/nota-fiscal";

type Tom = "neutro" | "alerta" | "perigo" | "ok";
const SITUACAO: Record<SituacaoItem, { Icone: LucideIcon; tom: Tom }> = {
  SEM_PRODUTO: { Icone: HelpCircle, tom: "perigo" },
  CONFERIR: { Icone: AlertTriangle, tom: "alerta" },
  NOVO: { Icone: PackagePlus, tom: "ok" },
  CASADO: { Icone: Check, tom: "ok" },
  IGNORADO: { Icone: Ban, tom: "neutro" },
};
const STATUS: Record<StatusNota, { Icone: LucideIcon; tom: Tom }> = {
  PENDENTE: { Icone: Clock, tom: "alerta" },
  CONFIRMADA: { Icone: Check, tom: "ok" },
  DESCARTADA: { Icone: Ban, tom: "neutro" },
};

export function SeloSituacao({ situacao, total }: { situacao: SituacaoItem; total?: number }) {
  const { Icone, tom } = SITUACAO[situacao];
  return <Selo tom={tom}><Icone aria-hidden className="mr-1 size-3.5" />{ROTULO_SITUACAO[situacao]}{total === undefined ? "" : `: ${total}`}</Selo>;
}

export function SeloStatusNota({ status }: { status: StatusNota }) {
  const { Icone, tom } = STATUS[status];
  return <Selo tom={tom}><Icone aria-hidden className="mr-1 size-3.5" />{ROTULO_STATUS_NOTA[status]}</Selo>;
}
