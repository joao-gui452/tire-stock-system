"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { registrarCamada, travarScroll } from "@/lib/camadas-modais";
import { caixaDe, transformRecolhido, type Caixa } from "@/lib/zoom-geometria";

type Fase = "inicio" | "aberto" | "fechando";

export const DUR_ABRIR_MS = 620;
export const DUR_FECHAR_MS = 420;

/**
 * Núcleo da animação zoom (FLIP) compartilhado por PopupZoom e Folha: mede a caixa final, nasce do
 * retângulo de origem e anima só `transform`. Cuida de Esc (só a camada do topo), trava de scroll com
 * contador, foco inicial no painel e devolução do foco a quem abriu.
 */
export function useZoom({ origem, medir, onFechado, aoPedirFechar, painelRef }: {
  origem: DOMRect | null;
  /** Mede a caixa final. Chamado antes da pintura e a cada resize; null = ainda não dá para medir. */
  medir: () => Caixa | null;
  /** Chamado depois da animação de saída (ou na hora, com "reduzir movimento"). */
  onFechado: () => void;
  /** Quando o pai controla o estado (Folha), o Esc só pede o fechamento a ele em vez de fechar direto. */
  aoPedirFechar?: () => void;
  painelRef: RefObject<HTMLElement | null>;
}) {
  const [fase, setFase] = useState<Fase>("inicio");
  const [alvo, setAlvo] = useState<Caixa | null>(null);
  const [de] = useState<Caixa>(() => caixaDe(origem, { largura: window.innerWidth, altura: window.innerHeight }));
  const reduzido = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fechandoRef = useRef(false);
  const quemAbriu = useRef<Element | null>(typeof document === "undefined" ? null : document.activeElement);
  const medirRef = useRef(medir);
  const onFechadoRef = useRef(onFechado);
  const aoPedirFecharRef = useRef(aoPedirFechar);
  aoPedirFecharRef.current = aoPedirFechar;
  medirRef.current = medir;
  onFechadoRef.current = onFechado;

  useLayoutEffect(() => {
    reduzido.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setAlvo(medirRef.current());
    const aoRedimensionar = () => setAlvo(medirRef.current());
    window.addEventListener("resize", aoRedimensionar);
    return () => window.removeEventListener("resize", aoRedimensionar);
  }, []);

  // Dois requestAnimationFrame: o 1º pinta o estado "inicio"; o 2º troca para "aberto" e dispara a transição.
  useEffect(() => {
    if (!alvo || fase !== "inicio") return;
    if (reduzido.current) { setFase("aberto"); return; }
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setFase("aberto")); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [alvo, fase]);

  const fechar = useCallback(() => {
    if (fechandoRef.current) return;
    fechandoRef.current = true;
    // O conteúdo pode ter crescido/encolhido desde a abertura: remede para a volta cair no lugar certo.
    const atual = medirRef.current();
    if (atual) setAlvo(atual);
    if (reduzido.current) { onFechadoRef.current(); return; }
    setFase("fechando");
    timer.current = setTimeout(() => onFechadoRef.current(), DUR_FECHAR_MS + 40);
  }, []);

  useEffect(() => {
    const camada = registrarCamada();
    const liberarScroll = travarScroll();
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape" && camada.ehTopo()) (aoPedirFecharRef.current ?? fechar)(); };
    window.addEventListener("keydown", aoTeclar);
    const abriu = quemAbriu.current;
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      camada.remover();
      liberarScroll();
      clearTimeout(timer.current);
      if (abriu instanceof HTMLElement && abriu.isConnected) abriu.focus({ preventScroll: true });
    };
  }, [fechar]);

  // Foco inicial no painel, sem roubar o de um campo que já tenha autoFocus.
  const pronto = alvo !== null;
  useEffect(() => {
    const painel = painelRef.current;
    if (pronto && painel && !painel.contains(document.activeElement)) painel.focus({ preventScroll: true });
  }, [pronto, painelRef]);

  const aberto = fase === "aberto";
  const anima = !reduzido.current;
  const dur = fase === "fechando" ? DUR_FECHAR_MS : DUR_ABRIR_MS;
  const curva = fase === "fechando" ? "cubic-bezier(0.4, 0, 0.2, 1)" : "cubic-bezier(0.32, 0.72, 0, 1)";
  const recolhido = alvo ? transformRecolhido(de, alvo) : "none";
  return { alvo, aberto, anima, dur, curva, recolhido, fechar };
}
