"use client";

import { useId } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { PREFERENCIAS_TEMA, type PreferenciaTema } from "@/lib/tema";
import { cn } from "@/lib/utils";
import { useTemaStore } from "@/store/tema-store";

const OPCOES: Record<PreferenciaTema, { rotulo: string; Icone: typeof Sun }> = {
  automatico: { rotulo: "Automático", Icone: SunMoon },
  claro: { rotulo: "Claro", Icone: Sun },
  escuro: { rotulo: "Escuro", Icone: Moon },
};

/** Escolha do tema (Automático segue o aparelho). São radios nativos: setas e leitor de tela já funcionam. */
export function SeletorTema({ className }: { className?: string }) {
  const nome = useId();
  const { preferencia, escolher } = useTemaStore();
  return (
    <fieldset className={cn("grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1", className)}>
      <legend className="sr-only">Tema da tela</legend>
      {PREFERENCIAS_TEMA.map((p) => {
        const { rotulo, Icone } = OPCOES[p];
        return (
          <label key={p} className="relative cursor-pointer">
            <input type="radio" name={nome} value={p} checked={preferencia === p} onChange={() => escolher(p)} className="peer sr-only" />
            <span className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-neutral-600 peer-checked:bg-white peer-checked:font-semibold peer-checked:text-marca-escuro peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-marca">
              <Icone className="size-4" aria-hidden /> {rotulo}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
