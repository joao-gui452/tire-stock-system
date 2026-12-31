import { create } from "zustand";
import type { Categoria, Produto, ProdutoLoteDetalhes } from "@borracharia/shared";
import { editarCelula, marcarRecusas, resolverConflitos, tirarSalvas, type CampoEditavel, type Pendencias } from "@/lib/edicao-produtos";
import type { EntradaCelula } from "@/lib/tabela-planilha";
import { useAuthStore } from "@/store/auth-store";

export const MOTIVO_SUGERIDO = "Completar cadastro";

interface PendenciasState {
  /** Alterações digitadas na tabela e ainda não salvas. Ficam fora da tela para sobreviver a troca de aba, busca, filtro e página. */
  pendencias: Pendencias;
  motivo: string;
  /** Devolve o erro do valor digitado (null = válido). */
  editar: (p: Produto, campo: CampoEditavel, texto: EntradaCelula, categoria: Categoria | undefined) => string | null;
  definirMotivo: (motivo: string) => void;
  descartar: () => void;
  restaurar: (pendencias: Pendencias) => void;
  marcarRecusas: (detalhes: ProdutoLoteDetalhes) => void;
  resolverConflitos: (ficarCom: "meus" | "sistema") => void;
  salvas: (enviadas: Pendencias) => void;
}

export const usePendencias = create<PendenciasState>((set, get) => ({
  pendencias: {},
  motivo: MOTIVO_SUGERIDO,
  editar: (p, campo, texto, categoria) => {
    const r = editarCelula(get().pendencias, p, campo, texto, categoria);
    set({ pendencias: r.pendencias });
    return r.erro;
  },
  definirMotivo: (motivo) => set({ motivo }),
  descartar: () => set({ pendencias: {}, motivo: MOTIVO_SUGERIDO }),
  restaurar: (pendencias) => set({ pendencias }),
  marcarRecusas: (detalhes) => set((s) => ({ pendencias: marcarRecusas(s.pendencias, detalhes) })),
  resolverConflitos: (ficarCom) => set((s) => ({ pendencias: resolverConflitos(s.pendencias, ficarCom) })),
  salvas: (enviadas) => set((s) => ({ pendencias: tirarSalvas(s.pendencias, enviadas), motivo: MOTIVO_SUGERIDO })),
}));

// Sessão que cai não apaga o que foi digitado: quem entra de novo continua. Outra pessoa nunca vê (tem custo ali).
let dono: string | null = null;
useAuthStore.subscribe(({ usuario }) => {
  if (!usuario) return;
  if (dono !== null && dono !== usuario.id) usePendencias.getState().descartar();
  dono = usuario.id;
});
