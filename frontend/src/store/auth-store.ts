import { create } from "zustand";
import type { UsuarioSessao } from "@borracharia/shared";

type Status = "carregando" | "autenticado" | "anonimo";

interface AuthState {
  status: Status;
  /** Access token SOMENTE em memória (nunca localStorage); o refresh vive em cookie httpOnly. */
  accessToken: string | null;
  usuario: UsuarioSessao | null;
  definirSessao: (accessToken: string, usuario: UsuarioSessao) => void;
  limparSessao: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: "carregando",
  accessToken: null,
  usuario: null,
  definirSessao: (accessToken, usuario) => set({ status: "autenticado", accessToken, usuario }),
  limparSessao: () => set({ status: "anonimo", accessToken: null, usuario: null }),
}));
