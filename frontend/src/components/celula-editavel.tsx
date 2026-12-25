"use client";

import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { CircleAlert } from "lucide-react";
import { toast } from "sonner";
import type { Passo } from "@/lib/tabela-planilha";
import { cn } from "@/lib/utils";

export interface EdicaoCelula {
  tipo: "numero" | "texto" | "lista";
  /** Só para tipo "lista". */
  opcoes?: readonly string[];
  /** Nome para o leitor de tela: "Preço de Pneu 175/70". */
  rotulo: string;
  /** Texto do campo ao editar. */
  texto: string;
  /** Texto da célula parada, já com R$ ou unidade ("" = vazia). */
  mostrar: string;
  /** Falta preencher: é para onde o Tab vai. */
  falta: boolean;
  /** Alterada e ainda não salva. `antes` é o valor gravado, para conferência. */
  alterada: { antes: string } | null;
  erro: string | null;
}

interface Props {
  edicao: EdicaoCelula;
  direita: boolean;
  editando: boolean;
  /** Texto que substitui o atual ao abrir. */
  inicial: string | undefined;
  ativa: boolean;
  /** Recebe o Tab (só uma célula da tabela por vez). */
  parada: boolean;
  onAbrir: (inicial?: string) => void;
  onFocar: () => void;
  onConfirmar: (texto: string, passo: Passo | null) => void;
  onCancelar: (textoAntes: string) => void;
  onMover: (passo: Passo) => void;
}

const SETAS: Partial<Record<string, Passo>> = { ArrowDown: "abaixo", ArrowUp: "acima", ArrowRight: "direita", ArrowLeft: "esquerda" };

/** Texto colado de uma planilha ou de um site; null se vieram várias células (juntá-las daria um valor errado). */
function textoColado(e: ClipboardEvent): string | null {
  const texto = e.clipboardData.getData("text").trim();
  if (!/[\n\r\t]/.test(texto)) return texto;
  toast.error("Cole um valor por vez");
  return null;
}

export function CelulaEditavel(props: Props) {
  return props.editando ? <CampoDaCelula {...props} /> : <CelulaParada {...props} />;
}

function CelulaParada({ edicao: e, direita, ativa, parada, onAbrir, onFocar, onMover }: Props) {
  function aoTeclar(ev: KeyboardEvent) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const seta = SETAS[ev.key];
    if (seta) onMover(seta);
    else if (ev.key === "F2") onAbrir();
    else if ((ev.key === "Delete" || ev.key === "Backspace") && e.tipo !== "lista") onAbrir("");
    else if (ev.key.length === 1 && ev.key !== " " && e.tipo !== "lista") onAbrir(ev.key); // digitar já começa a preencher
    else return;
    ev.preventDefault();
  }
  const situacao = e.erro ? `, erro: ${e.erro}` : e.alterada ? ", alterado, falta salvar" : "";
  return (
    <button
      type="button"
      data-ativa={ativa}
      tabIndex={parada ? 0 : -1}
      aria-label={`${e.rotulo}: ${e.mostrar || "vazio"}${situacao}. Editar`}
      title={e.erro ?? (e.alterada ? `Antes: ${e.alterada.antes || "vazio"}` : e.falta ? "Clique para preencher" : undefined)}
      onClick={() => onAbrir()}
      onFocus={onFocar}
      onKeyDown={aoTeclar}
      onPaste={(ev) => { ev.preventDefault(); const t = textoColado(ev); if (t !== null && e.tipo !== "lista") onAbrir(t); }}
      className={cn(
        "flex h-8 w-full min-w-[5.5rem] cursor-text items-center gap-1.5 rounded-lg border border-transparent px-2 outline-none hover:border-neutral-300 focus-visible:ring-2 focus-visible:ring-marca [@media(pointer:coarse)]:h-11",
        direita ? "justify-end" : "justify-start",
        e.falta && "bg-neutral-100 text-neutral-500",
        e.alterada && "bg-amber-100 font-semibold text-amber-800",
        e.erro && "border-red-600 bg-red-50 font-semibold text-red-700",
      )}
    >
      {e.erro ? <CircleAlert aria-hidden className="size-4 shrink-0" /> : null}
      <span className="truncate">{e.mostrar || (e.alterada ? "vazio" : "—")}</span>
    </button>
  );
}

function CampoDaCelula({ edicao: e, direita, inicial, onConfirmar, onCancelar }: Props) {
  // Fotografia da abertura: é para onde o Esc volta, mesmo depois de um Enter recusado.
  const [antes] = useState(e.texto);
  const [texto, setTexto] = useState(inicial ?? e.texto);
  /** Enter, Tab e Esc já decidiram o destino: o blur que vem depois não confirma de novo. */
  const resolvido = useRef(false);

  function aoTeclar(ev: KeyboardEvent) {
    if (ev.nativeEvent.isComposing) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      resolvido.current = true;
      onCancelar(antes);
    } else if (ev.key === "Enter" || ev.key === "Tab") {
      ev.preventDefault();
      resolvido.current = true;
      onConfirmar(texto, ev.key === "Enter" ? (ev.shiftKey ? "acima" : "abaixo") : ev.shiftKey ? "faltaAntes" : "falta");
      // Recusado: a edição continua aberta e o blur volta a valer.
      queueMicrotask(() => { resolvido.current = false; });
    }
  }
  const comum = {
    "data-ativa": true,
    "aria-label": e.rotulo,
    "aria-invalid": e.erro !== null,
    value: texto,
    onKeyDown: aoTeclar,
    onBlur: () => { if (!resolvido.current) onConfirmar(texto, null); },
    className: cn(
      "h-8 w-full min-w-[5.5rem] rounded-lg border-2 border-marca bg-white px-[7px] text-sm text-neutral-900 outline-none [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:text-base",
      direita && "text-right tabular-nums", e.erro && "border-red-600",
    ),
  };
  return (
    <span className="relative block">
      {e.tipo === "lista" ? (
        <select {...comum} onChange={(ev) => setTexto(ev.target.value)}>
          <option value="">—</option>
          {(e.opcoes ?? []).map((o) => <option key={o}>{o}</option>)}
        </select>
      ) : (
        <input
          {...comum}
          size={1}
          autoComplete="off"
          maxLength={80}
          inputMode={e.tipo === "numero" ? "decimal" : "text"}
          onChange={(ev) => setTexto(ev.target.value)}
          onPaste={(ev) => { if (textoColado(ev) === null) ev.preventDefault(); }}
        />
      )}
      {e.erro ? (
        <span role="alert" className={cn("absolute top-full z-20 mt-1 w-max max-w-64 whitespace-normal rounded-lg border border-red-300 bg-red-50 px-2 py-1 text-left text-xs font-medium text-red-700", direita ? "right-0" : "left-0")}>{e.erro}</span>
      ) : null}
    </span>
  );
}
