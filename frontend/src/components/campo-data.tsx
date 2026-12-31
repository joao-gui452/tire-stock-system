"use client";

import { CalendarDays } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Calendario, CalendarioFlutuante } from "@/components/calendario";
import { Folha } from "@/components/folha";
import { useTelaPequena } from "@/hooks/use-tela-pequena";
import { isoParaBr, normalizarEntradaData, reconciliarCampoData, validarDataBr } from "@/lib/datas";
import { cn } from "@/lib/utils";

interface Props {
  /** Valor ISO (YYYY-MM-DD) ou "" quando vazio/inválido. */
  valor: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  id?: string;
  "aria-label"?: string;
  /** Nome do calendário: diz qual data está sendo escolhida. */
  titulo?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Campo de data sempre em dd/mm/aaaa (o input nativo segue o idioma do navegador e não dá para forçar).
 * Digita com máscara automática; o botão abre o calendário do sistema: colado ao campo ou, no celular, numa folha.
 */
export function CampoData({ valor, onChange, min, max, id, disabled, className, "aria-label": ariaLabel, titulo = "Escolher a data" }: Props) {
  const idGerado = useId();
  const idCampo = id ?? idGerado;
  const idErro = `${idCampo}-erro`;
  const [texto, setTexto] = useState(() => isoParaBr(valor));
  const [tocado, setTocado] = useState(false);
  const [aberto, setAberto] = useState(false);
  const telaPequena = useTelaPequena();
  const campo = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  const informado = useRef(valor);

  const informar = (iso: string): void => {
    informado.current = iso;
    onChange(iso);
  };

  // Reage ao que muda fora da digitação: valor trocado pelo pai ou min/max que passam a aceitar a data recusada.
  // Antes da pintura: ao trocar De e Até de uma vez, o texto antigo não aparece (nem acusa erro) contra o limite novo.
  useLayoutEffect(() => {
    const r = reconciliarCampoData({ texto, valor, informado: informado.current, min, max });
    informado.current = valor;
    if (r.texto !== texto) setTexto(r.texto);
    if (r.informar !== null) informar(r.informar);
    // Só estes valores importam: `texto` e `onChange` mudam na digitação, que já informa o pai em `alterar`.
  }, [valor, min, max]);

  const { erro } = validarDataBr(texto, { min, max });
  const mostrarErro = tocado && erro !== null;

  const alterar = (bruto: string): void => {
    const novo = normalizarEntradaData(bruto);
    setTexto(novo);
    const r = validarDataBr(novo, { min, max });
    informar(r.iso);
  };

  const alternarCalendario = (): void => {
    // O Safari não foca o botão tocado, e é a ele que o foco volta quando o calendário fecha.
    botao.current?.focus({ preventScroll: true });
    setAberto((a) => !a);
  };

  const escolher = (iso: string): void => {
    setTocado(true);
    alterar(isoParaBr(iso));
    setAberto(false);
    botao.current?.focus({ preventScroll: true });
  };

  const calendario = { valor, min, max, onEscolher: escolher };

  return (
    <div ref={campo} className={cn("relative", className)}>
      <input
        id={idCampo}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        maxLength={10}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={mostrarErro}
        aria-describedby={mostrarErro ? idErro : undefined}
        value={texto}
        onChange={(e) => alterar(e.target.value)}
        onBlur={() => setTocado(true)}
        className={cn(
          "min-h-12 w-full rounded-xl border bg-white pl-3 pr-12 text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 disabled:opacity-50",
          mostrarErro ? "border-red-600 focus:border-red-600 focus:ring-red-600/30" : "border-neutral-300 focus:border-marca focus:ring-marca/30",
        )}
      />
      <button
        ref={botao}
        type="button"
        onClick={alternarCalendario}
        disabled={disabled}
        aria-label={`Abrir calendário: ${titulo}`}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        className="absolute right-0 top-0 inline-flex size-12 items-center justify-center rounded-xl text-neutral-600 toque hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-marca active:bg-neutral-100 disabled:opacity-50"
      >
        <CalendarDays className="size-5" aria-hidden />
      </button>
      {mostrarErro ? <p id={idErro} role="alert" className="mt-1 text-sm font-medium text-red-600">{erro}</p> : null}
      {aberto && !telaPequena ? <CalendarioFlutuante campo={campo} botao={botao} titulo={titulo} onFechar={() => setAberto(false)} {...calendario} /> : null}
      <Folha aberta={aberto && telaPequena} titulo={titulo} onFechar={() => setAberto(false)}>
        <div className="-mx-2"><Calendario {...calendario} /></div>
      </Folha>
    </div>
  );
}
