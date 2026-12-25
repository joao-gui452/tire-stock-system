"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { brParaIso, isoParaBr, normalizarEntradaData, validarDataBr } from "@/lib/datas";
import { cn } from "@/lib/utils";

interface Props {
  /** Valor ISO (YYYY-MM-DD) ou "" quando vazio/inválido. */
  valor: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  id?: string;
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Campo de data sempre em dd/mm/aaaa (o input nativo segue o idioma do navegador e não dá para forçar).
 * Digita com máscara automática; o botão abre o calendário nativo (input date escondido).
 */
export function CampoData({ valor, onChange, min, max, id, disabled, className, "aria-label": ariaLabel }: Props) {
  const idGerado = useId();
  const idCampo = id ?? idGerado;
  const idErro = `${idCampo}-erro`;
  const [texto, setTexto] = useState(() => isoParaBr(valor));
  const [tocado, setTocado] = useState(false);
  const seletor = useRef<HTMLInputElement>(null);

  // Sincroniza quando o pai muda o valor (ex.: botão "hoje"), sem atropelar a digitação em andamento.
  useEffect(() => {
    setTexto((atual) => {
      const isoAtual = brParaIso(atual);
      if (isoAtual === valor || (valor === "" && isoAtual === "")) return atual;
      return isoParaBr(valor);
    });
  }, [valor]);

  const { erro } = validarDataBr(texto, { min, max });
  const mostrarErro = tocado && erro !== null;

  const alterar = (bruto: string): void => {
    const novo = normalizarEntradaData(bruto);
    setTexto(novo);
    const r = validarDataBr(novo, { min, max });
    onChange(r.iso);
  };

  const abrirCalendario = (): void => {
    const el = seletor.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      // Navegador sem showPicker (ou sem gesto do usuário): o foco/clique no input nativo abre o seletor.
      el.focus();
      el.click();
    }
  };

  return (
    <div className={cn("relative", className)}>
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
        type="button"
        onClick={abrirCalendario}
        disabled={disabled}
        aria-label="Abrir calendário"
        className="absolute right-0 top-0 inline-flex size-12 items-center justify-center rounded-xl text-neutral-600 active:bg-neutral-100 disabled:opacity-50"
      >
        <CalendarDays className="size-5" aria-hidden />
      </button>
      <input
        ref={seletor}
        type="date"
        tabIndex={-1}
        aria-hidden
        min={min}
        max={max}
        value={valor}
        onChange={(e) => { setTocado(true); alterar(isoParaBr(e.target.value)); }}
        className="pointer-events-none absolute bottom-0 right-0 size-0 opacity-0"
      />
      {mostrarErro ? <p id={idErro} role="alert" className="mt-1 text-sm font-medium text-red-600">{erro}</p> : null}
    </div>
  );
}
