"use client";

import { useSyncExternalStore } from "react";

/** Abaixo do `md` do Tailwind: onde a barra de navegação fica embaixo e as tabelas podem virar cartões. */
const CONSULTA = "(max-width: 767.98px)";

function acompanhar(avisar: () => void): () => void {
  const consulta = window.matchMedia(CONSULTA);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}

export const useTelaPequena = (): boolean => useSyncExternalStore(acompanhar, () => window.matchMedia(CONSULTA).matches, () => false);
