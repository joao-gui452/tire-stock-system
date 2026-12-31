"use client";

import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { CircleAlert } from "lucide-react";
import { toast } from "sonner";
import { ehNaoSeAplica, NAO_SE_APLICA } from "@borracharia/shared";
import { TEXTO_NAO_SE_APLICA, type EntradaCelula, type Passo } from "@/lib/tabela-planilha";
import { cn } from "@/lib/utils";

export interface EdicaoCelula {
  tipo: "numero" | "texto" | "lista";
  /** Só para tipo "lista". */
  opcoes?: readonly string[];
  /** Nome para o leitor de tela: "Preço de Pneu 175/70". */
  rotulo: string;
  /** O que o campo traz ao editar: um texto ou "Não se aplica". */
  entrada: EntradaCelula;
  /** Dá para marcar "Não se aplica" (só características, nunca preço ou custo). */
  podeDispensar: boolean;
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
  onConfirmar: (entrada: EntradaCelula, passo: Passo | null) => void;
  onCancelar: (antes: EntradaCelula) => void;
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
        ehNaoSeAplica(e.entrada) && "text-neutral-500",
        e.alterada && "bg-amber-100 font-semibold text-amber-800",
        e.erro && "border-red-600 bg-red-50 font-semibold text-red-700",
      )}
    >
      {e.erro ? <CircleAlert aria-hidden className="size-4 shrink-0" /> : null}
      <span className="truncate">{e.mostrar || (e.alterada ? "vazio" : "—")}</span>
    </button>
  );
}

/** Valor da opção "Não se aplica" na lista: não bate com nenhuma opção escrita pela loja. */
const OPCAO_NAO_SE_APLICA = "\u0000nao-se-aplica";

function CampoDaCelula({ edicao: e, direita, inicial, onConfirmar, onCancelar }: Props) {
  // Fotografia da abertura: é para onde o Esc volta, mesmo depois de um Enter recusado.
  const [antes] = useState(e.entrada);
  const [entrada, setEntrada] = useState<EntradaCelula>(inicial ?? e.entrada);
  const dispensada = ehNaoSeAplica(entrada);
  /** Enter, Tab e Esc já decidiram o destino: o blur que vem depois não confirma de novo. */
  const resolvido = useRef(false);

  /** Marca (ou desmarca) e já fecha a célula. */
  function alternarDispensa() {
    resolvido.current = true;
    onConfirmar(dispensada ? "" : NAO_SE_APLICA, null);
    queueMicrotask(() => { resolvido.current = false; });
  }

  function aoTeclar(ev: KeyboardEvent) {
    if (ev.nativeEvent.isComposing) return;
    if (ev.altKey && ev.code === "KeyN" && e.podeDispensar) {
      ev.preventDefault();
      alternarDispensa();
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      resolvido.current = true;
      onCancelar(antes);
    } else if (ev.key === "Enter" || ev.key === "Tab") {
      ev.preventDefault();
      resolvido.current = true;
      onConfirmar(entrada, ev.key === "Enter" ? (ev.shiftKey ? "acima" : "abaixo") : ev.shiftKey ? "faltaAntes" : "falta");
      // Recusado: a edição continua aberta e o blur volta a valer.
      queueMicrotask(() => { resolvido.current = false; });
    }
  }
  const comum = {
    "data-ativa": true,
    "aria-label": e.rotulo,
    "aria-invalid": e.erro !== null,
    onKeyDown: aoTeclar,
    onBlur: () => { if (!resolvido.current) onConfirmar(entrada, null); },
    className: cn(
      "h-8 w-full min-w-[5.5rem] rounded-lg border-2 border-marca bg-white px-[7px] text-sm text-neutral-900 outline-none [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:text-base",
      direita && "text-right tabular-nums", e.erro && "border-red-600",
    ),
  };
  return (
    <span className="relative block">
      {e.tipo === "lista" ? (
        <select {...comum} value={dispensada ? OPCAO_NAO_SE_APLICA : entrada} onChange={(ev) => setEntrada(ev.target.value === OPCAO_NAO_SE_APLICA ? NAO_SE_APLICA : ev.target.value)}>
          <option value="">—</option>
          {(e.opcoes ?? []).map((o) => <option key={o}>{o}</option>)}
          {e.podeDispensar ? <option value={OPCAO_NAO_SE_APLICA}>{TEXTO_NAO_SE_APLICA}</option> : null}
        </select>
      ) : (
        <input
          {...comum}
          value={dispensada ? "" : entrada}
          placeholder={dispensada ? TEXTO_NAO_SE_APLICA : undefined}
          size={1}
          autoComplete="off"
          maxLength={80}
          inputMode={e.tipo === "numero" ? "decimal" : "text"}
          onChange={(ev) => setEntrada(ev.target.value)}
          onPaste={(ev) => { if (textoColado(ev) === null) ev.preventDefault(); }}
        />
      )}
      <span className={cn("absolute top-full z-20 mt-1 flex w-max max-w-64 flex-col gap-1", direita ? "right-0 items-end" : "left-0 items-start")}>
        {e.erro ? <span role="alert" className="whitespace-normal rounded-lg border border-red-300 bg-red-50 px-2 py-1 text-left text-xs font-medium text-red-700">{e.erro}</span> : null}
        {e.podeDispensar && e.tipo !== "lista" ? (
          <button
            type="button"
            tabIndex={-1}
            aria-keyshortcuts="Alt+N"
            title="Alt+N"
            onMouseDown={(ev) => ev.preventDefault() /* o campo não perde o foco, senão a célula fecharia antes do clique */}
            onClick={alternarDispensa}
            className="min-h-8 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs font-medium text-neutral-700 shadow-md hover:bg-neutral-50 [@media(pointer:coarse)]:min-h-11"
          >
            {dispensada ? "Deixar em branco" : TEXTO_NAO_SE_APLICA}
          </button>
        ) : null}
      </span>
    </span>
  );
}
