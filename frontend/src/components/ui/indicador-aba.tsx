"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Traço da aba escolhida, que desliza até ela. Fica dentro da fileira (`relative`) e segue o filho com
 * `data-aba-ativa`. Uma barra de 1px esticada: só `transform` muda, sem refazer o layout.
 */
export function IndicadorAba() {
  const traco = useRef<HTMLSpanElement>(null);
  // Sem dependências: a contagem ao lado do nome muda a largura das abas.
  useLayoutEffect(() => {
    const ativa = traco.current?.parentElement?.querySelector<HTMLElement>("[data-aba-ativa]");
    if (!traco.current || !ativa) return;
    const destino = `translateX(${ativa.offsetLeft}px) scaleX(${ativa.offsetWidth})`;
    if (traco.current.style.transform === destino) return;
    const primeira = traco.current.style.transform === "";
    traco.current.style.transform = destino;
    // Ao abrir a tela ele já nasce no lugar; só as trocas deslizam.
    if (primeira) requestAnimationFrame(() => traco.current?.classList.add("transition-transform"));
  });
  return <span ref={traco} aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-px origin-left bg-marca duration-rapida ease-suave motion-reduce:!transition-none" />;
}
