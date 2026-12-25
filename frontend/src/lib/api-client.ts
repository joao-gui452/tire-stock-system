"use client";

import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { erroApiSchema, loginRespostaSchema, type LoginResposta } from "@borracharia/shared";
import type { z } from "zod";
import { env } from "./env";
import { useAuthStore } from "@/store/auth-store";

/**
 * Cliente único da API (baseURL absoluta → Fastify). NUNCA usar fetch('/api/...') relativo em
 * componentes cliente: resolveria para o Next (porta 3000) e devolveria HTML.
 */
export const api = axios.create({ baseURL: env.API_URL, withCredentials: true, timeout: 15_000 });

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

let refreshEmCurso: Promise<LoginResposta | null> | null = null;

/**
 * O cookie de sessão vale uma vez só, e as abas o dividem: duas renovações ao mesmo tempo pareceriam roubo e o
 * servidor encerraria tudo. A trava do navegador põe as abas em fila; cada uma já usa o cookie novo da anterior.
 */
const emFilaEntreAbas = async <T>(fn: () => Promise<T>): Promise<T> => ("locks" in navigator ? await navigator.locks.request("borracharia:sessao", fn) : await fn());

/** Uma única renovação por vez: o refresh é rotacionado, duas chamadas paralelas revogariam a sessão. */
export function renovarSessao(): Promise<LoginResposta | null> {
  refreshEmCurso ??= emFilaEntreAbas(async () => {
    try {
      const resp = await axios.post(`${env.API_URL}/auth/refresh`, {}, { withCredentials: true, timeout: 15_000 });
      const sessao = loginRespostaSchema.parse(resp.data);
      useAuthStore.getState().definirSessao(sessao.accessToken, sessao.usuario);
      return sessao;
    } catch {
      useAuthStore.getState().limparSessao();
      return null;
    } finally {
      refreshEmCurso = null;
    }
  });
  return refreshEmCurso;
}

type ConfigComRetry = InternalAxiosRequestConfig & { _tentouRefresh?: boolean };

api.interceptors.response.use(
  (r) => r,
  async (erro: AxiosError) => {
    const config = erro.config as ConfigComRetry | undefined;
    const ehAuth = config?.url?.startsWith("/auth/") ?? false;
    if (erro.response?.status === 401 && config && !config._tentouRefresh && !ehAuth) {
      config._tentouRefresh = true;
      const sessao = await renovarSessao();
      if (sessao) return api.request(config);
    }
    return Promise.reject(erro);
  },
);

/** Mensagem amigável a partir do formato padrão de erro da API. */
export function mensagemDeErro(erro: unknown): string {
  if (axios.isAxiosError(erro)) {
    const corpo = erroApiSchema.safeParse(erro.response?.data);
    if (corpo.success) return corpo.data.erro.mensagem;
    if (!erro.response) return "Sem conexão com o servidor";
  }
  return "Algo deu errado. Tente de novo.";
}

/** `detalhes` do erro no formato que a rota promete; null se o erro é de outro tipo. */
export function detalhesDoErro<T>(erro: unknown, formato: z.ZodType<T>): T | null {
  const corpo = axios.isAxiosError(erro) ? erroApiSchema.safeParse(erro.response?.data) : null;
  const detalhes = corpo?.success ? formato.safeParse(corpo.data.erro.detalhes) : null;
  return detalhes?.success ? detalhes.data : null;
}
