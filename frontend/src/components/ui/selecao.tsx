"use client";

import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search } from "lucide-react";
import { Folha } from "@/components/folha";
import { useTelaPequena } from "@/hooks/use-tela-pequena";
import { posicionarCalendario } from "@/lib/calendario";
import { acharPorDigitacao, filtrarOpcoes, moverNaLista, precisaDeBusca, type Opcao } from "@/lib/selecao";
import { cn } from "@/lib/utils";

/** Pausa (ms) que encerra o texto digitado para pular até uma opção. */
const PAUSA_DIGITACAO = 600;
/** Altura da lista flutuante (px). Com menos espaço ela encolhe e rola, sem passar do mínimo. */
const ALTURA_MAXIMA = 352;
const ALTURA_MINIMA = 176;
/** Distância do campo mais a margem da tela. */
const FOLGA = 12;

interface PropsLista<V extends string> {
  titulo: string;
  opcoes: readonly Opcao<V>[];
  valor: string;
  onEscolher: (valor: V) => void;
}

/** Campo de escolha do sistema, no lugar do <select> nativo: lista colada ao campo ou, no celular, numa folha. */
export function Selecao<V extends string>({ titulo, opcoes, valor, onMudar, vazio = "Escolha…", refCampo }: {
  /** O que está sendo escolhido: título da folha e nome da lista para leitores de tela. */
  titulo: string;
  opcoes: readonly Opcao<V>[];
  valor: string;
  onMudar: (valor: V) => void;
  /** Texto do campo enquanto o valor é "". */
  vazio?: string;
  /** Para o formulário levar o foco ao campo com erro. */
  refCampo?: Ref<HTMLButtonElement | null>;
}) {
  const [aberta, setAberta] = useState(false);
  const telaPequena = useTelaPequena();
  const botao = useRef<HTMLButtonElement>(null);
  const idLista = useId();
  useImperativeHandle<HTMLButtonElement | null, HTMLButtonElement | null>(refCampo, () => botao.current, []);

  const fechar = useCallback(() => {
    setAberta(false);
    botao.current?.focus({ preventScroll: true });
  }, []);
  const alternar = () => {
    // O Safari não foca o botão tocado, e é a ele que o foco volta quando a lista fecha.
    botao.current?.focus({ preventScroll: true });
    setAberta((a) => !a);
  };
  const escolher = (v: V) => {
    if (v !== valor) onMudar(v);
    fechar();
  };
  const lista = { titulo, opcoes, valor, onEscolher: escolher };
  // Valor antigo que saiu da lista continua aparecendo como está.
  const texto = valor === "" ? vazio : opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;

  return (
    <>
      <button
        ref={botao}
        type="button"
        aria-haspopup={telaPequena ? "dialog" : "listbox"}
        aria-expanded={aberta}
        aria-controls={aberta && !telaPequena ? idLista : undefined}
        onClick={alternar}
        onKeyDown={(e) => {
          if (aberta || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          setAberta(true);
        }}
        className={cn(
          "flex min-h-12 w-full items-center gap-2 rounded-xl border bg-white pl-3 pr-2.5 text-left text-base text-neutral-900 toque hover:border-neutral-400 focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/30",
          aberta ? "border-marca ring-2 ring-marca/30" : "border-neutral-300",
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", valor === "" && "text-neutral-500")}>{texto}</span>
        <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-neutral-500 transition-transform duration-rapida ease-suave motion-reduce:transition-none", aberta && "rotate-180 text-marca-escuro")} />
      </button>
      {aberta && !telaPequena ? <ListaFlutuante id={idLista} botao={botao} onFechar={() => setAberta(false)} onCancelar={fechar} {...lista} /> : null}
      <Folha aberta={aberta && telaPequena} titulo={titulo} onFechar={() => setAberta(false)}>
        <div className="-mx-2"><ListaOpcoes toque {...lista} /></div>
      </Folha>
    </>
  );
}

/** Painel colado ao campo. Fica no <body> para nenhum contêiner cortar e acompanha a rolagem. */
function ListaFlutuante<V extends string>({ id, botao, onFechar, onCancelar, ...lista }: PropsLista<V> & {
  id: string;
  botao: RefObject<HTMLButtonElement | null>;
  /** Fecha sem mexer no foco (clicou em outro lugar). */
  onFechar: () => void;
  /** Fecha e devolve o foco ao campo. */
  onCancelar: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const acoes = useRef({ onFechar, onCancelar });
  acoes.current = { onFechar, onCancelar };

  useLayoutEffect(() => {
    const posicionar = () => {
      if (!botao.current || !painel.current) return;
      const r = botao.current.getBoundingClientRect();
      // O campo saiu da tela com a rolagem: não há mais a que ficar colado.
      if (r.bottom < 0 || r.top > window.innerHeight) { acoes.current.onCancelar(); return; }
      // Encolhe para caber embaixo ou em cima do campo: ao lado ela cobriria os campos vizinhos.
      const espaco = Math.max(window.innerHeight - r.bottom, r.top) - FOLGA;
      painel.current.style.maxHeight = `${Math.min(ALTURA_MAXIMA, Math.max(ALTURA_MINIMA, espaco))}px`;
      painel.current.style.minWidth = `${r.width}px`;
      const { offsetWidth: largura, offsetHeight: altura } = painel.current;
      setPos(posicionarCalendario(r, { largura, altura }, { largura: document.documentElement.clientWidth, altura: window.innerHeight }));
    };
    posicionar();
    // A busca encolhe a lista: aberta para cima, ela precisa descer junto.
    const observador = new ResizeObserver(posicionar);
    if (painel.current) observador.observe(painel.current);
    window.addEventListener("scroll", posicionar, true);
    window.addEventListener("resize", posicionar);
    return () => {
      observador.disconnect();
      window.removeEventListener("scroll", posicionar, true);
      window.removeEventListener("resize", posicionar);
    };
  }, [botao]);

  useEffect(() => {
    const aoTeclar = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Tab") return;
      // O Esc não fecha junto o popup em que o campo estiver; o Tab segue do campo para o próximo.
      if (e.key === "Escape") e.stopPropagation();
      acoes.current.onCancelar();
    };
    const aoApontar = (e: PointerEvent) => {
      const alvo = e.target;
      if (!(alvo instanceof Node) || painel.current?.contains(alvo) || botao.current?.contains(alvo)) return;
      // Clicar no rótulo aciona o botão, que já alterna a lista.
      if ([...(botao.current?.labels ?? [])].some((l) => l.contains(alvo))) return;
      acoes.current.onFechar();
    };
    document.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("pointerdown", aoApontar, true);
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("pointerdown", aoApontar, true);
    };
  }, [botao]);

  return createPortal(
    <div
      ref={painel}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
      className="surgir fixed z-[60] flex w-max max-w-[min(24rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-neutral-300 bg-white p-1.5 text-neutral-900 shadow-xl"
    >
      <ListaOpcoes id={id} {...lista} />
    </div>,
    document.body,
  );
}

/** A lista em si, com busca quando é comprida. O foco fica na busca ou na lista; a opção "ativa" anda com as setas. */
export function ListaOpcoes<V extends string>({ id, titulo, opcoes, valor, onEscolher, toque = false }: PropsLista<V> & { id?: string; /** Na folha do celular: linhas altas, e a busca não abre o teclado sozinha. */ toque?: boolean }) {
  const idGerado = useId();
  const idLista = id ?? idGerado;
  const comBusca = precisaDeBusca(opcoes.length);
  const [busca, setBusca] = useState("");
  const [ativa, setAtiva] = useState(() => opcoes.findIndex((o) => o.valor === valor));
  const visiveis = filtrarOpcoes(opcoes, busca);
  const campoBusca = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const digitado = useRef({ texto: "", em: 0 });

  useEffect(() => {
    // Na abertura o painel ainda está invisível enquanto é medido, e elemento invisível não recebe foco.
    const quadro = requestAnimationFrame(() => {
      (toque ? lista.current : campoBusca.current ?? lista.current)?.focus({ preventScroll: true });
      lista.current?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(quadro);
  }, [toque]);

  const irPara = (i: number) => {
    setAtiva(i);
    lista.current?.children[i]?.scrollIntoView({ block: "nearest" });
  };

  const aoTeclar = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const naBusca = e.target === campoBusca.current;
    const agora = Date.now();
    const digitando = agora - digitado.current.em < PAUSA_DIGITACAO;
    if (e.key === "Enter" || (e.key === " " && !naBusca && !digitando)) {
      e.preventDefault();
      const o = visiveis[ativa];
      if (o) onEscolher(o.valor);
      return;
    }
    // Na busca, Home e End são do texto.
    const destino = naBusca && (e.key === "Home" || e.key === "End") ? null : moverNaLista(ativa, e.key, visiveis.length);
    if (destino !== null) {
      e.preventDefault();
      irPara(destino);
      return;
    }
    if (naBusca || e.key.length !== 1) return;
    e.preventDefault();
    digitado.current = { texto: (digitando ? digitado.current.texto : "") + e.key, em: agora };
    const achada = acharPorDigitacao(visiveis, digitado.current.texto, ativa);
    if (achada >= 0) irPara(achada);
  };

  const idOpcao = (i: number) => `${idLista}-${i}`;
  const idAtiva = visiveis[ativa] ? idOpcao(ativa) : undefined;

  return (
    <div onKeyDown={aoTeclar} className="flex min-h-0 flex-1 flex-col">
      {comBusca ? (
        <div className={cn("relative mb-1.5 shrink-0", toque && "mx-2")}>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
          <input
            ref={campoBusca}
            type="text"
            size={1}
            role="combobox"
            aria-expanded
            aria-controls={idLista}
            aria-activedescendant={idAtiva}
            aria-autocomplete="list"
            aria-label={`Buscar em ${titulo}`}
            autoComplete="off"
            placeholder="Buscar…"
            value={busca}
            onChange={(e) => { setBusca(e.target.value); setAtiva(e.target.value.trim() ? 0 : -1); }}
            className="min-h-11 w-full rounded-xl border border-transparent bg-neutral-100 pl-9 pr-3 text-neutral-900 placeholder:text-neutral-500 focus:border-marca focus:outline-none"
          />
        </div>
      ) : null}
      <ul
        ref={lista}
        id={idLista}
        role="listbox"
        aria-label={titulo}
        aria-activedescendant={idAtiva}
        tabIndex={comBusca && !toque ? -1 : 0}
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain [scrollbar-width:thin] focus:outline-none"
      >
        {visiveis.map((o, i) => {
          const escolhida = o.valor === valor;
          return (
            <li
              key={o.valor}
              id={idOpcao(i)}
              role="option"
              aria-selected={escolhida}
              onClick={() => onEscolher(o.valor)}
              onPointerMove={(e) => { if (e.pointerType === "mouse" && i !== ativa) setAtiva(i); }}
              className={cn(
                "flex cursor-pointer select-none items-center gap-3 rounded-xl px-3 py-2 toque",
                toque ? "min-h-12 text-base active:bg-neutral-100" : "min-h-10 text-sm",
                escolhida ? "bg-marca-claro font-semibold text-marca-escuro" : o.valor === "" ? "text-neutral-500" : "text-neutral-800",
                i === ativa && (escolhida ? "ring-2 ring-inset ring-marca/40" : "bg-neutral-100"),
              )}
            >
              <MarcaRoda escolhida={escolhida} />
              <span className="min-w-0 flex-1 break-words">{o.rotulo}</span>
            </li>
          );
        })}
      </ul>
      {visiveis.length === 0 ? <p role="status" className="px-3 py-4 text-center text-sm text-neutral-500">Nenhuma opção encontrada.</p> : null}
    </div>
  );
}

/** O pneu do ícone do app como marca de escolha: só o contorno nas outras opções, a roda inteira na escolhida. */
function MarcaRoda({ escolhida }: { escolhida: boolean }) {
  if (!escolhida) {
    return <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0 text-neutral-400"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;
  }
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="girar-roda size-5 shrink-0 text-marca" fill="none" stroke="currentColor">
      <circle cx="10" cy="10" r="7.5" strokeWidth="4" />
      {[0, 72, 144, 216, 288].map((g) => <path key={g} d="M10 10V5" strokeWidth="1.5" transform={`rotate(${g} 10 10)`} />)}
      <circle cx="10" cy="10" r="1.75" fill="currentColor" stroke="none" />
    </svg>
  );
}
