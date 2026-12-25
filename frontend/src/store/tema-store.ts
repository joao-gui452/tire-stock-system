import { create } from "zustand";
import { CHAVE_TEMA, CONSULTA_ESCURO, aplicarTema, guardarPreferencia, lerPreferencia, resolverEscuro, type PreferenciaTema } from "@/lib/tema";

const armazem = () => window.localStorage;
const sistemaEscuro = () => window.matchMedia(CONSULTA_ESCURO).matches;

interface TemaState {
  preferencia: PreferenciaTema;
  /** Tema em vigor, já resolvido (para componentes que recebem o tema por propriedade, como os avisos). */
  escuro: boolean;
  escolher: (preferencia: PreferenciaTema) => void;
}

export const useTemaStore = create<TemaState>((set) => ({
  preferencia: "automatico",
  escuro: false,
  escolher: (preferencia) => {
    guardarPreferencia(armazem, preferencia);
    set(vigorar(preferencia));
  },
}));

function vigorar(preferencia: PreferenciaTema): Pick<TemaState, "preferencia" | "escuro"> {
  const escuro = resolverEscuro(preferencia, sistemaEscuro());
  aplicarTema(document, escuro);
  return { preferencia, escuro };
}

/** Lê a escolha guardada e acompanha o aparelho e as outras abas. Devolve a função que desliga. */
export function iniciarTema(): () => void {
  const recarregar = () => useTemaStore.setState(vigorar(lerPreferencia(armazem)));
  // Usa a preferência em memória: sem localStorage, reler apagaria a escolha feita nesta sessão.
  const aoMudarSistema = () => useTemaStore.setState(vigorar(useTemaStore.getState().preferencia));
  const aoMudarOutraAba = (e: StorageEvent) => { if (e.key === CHAVE_TEMA || e.key === null) recarregar(); };

  recarregar();
  const consulta = window.matchMedia(CONSULTA_ESCURO);
  consulta.addEventListener("change", aoMudarSistema);
  window.addEventListener("storage", aoMudarOutraAba);
  return () => {
    consulta.removeEventListener("change", aoMudarSistema);
    window.removeEventListener("storage", aoMudarOutraAba);
  };
}
