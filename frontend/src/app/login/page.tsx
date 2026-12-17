"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginRespostaSchema, loginSchema, type LoginInput } from "@borracharia/shared";
import { toast } from "sonner";
import { api, mensagemDeErro } from "@/lib/api-client";
import { Botao, Campo, Input } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";

export default function LoginPage() {
  const router = useRouter();
  const { status, definirSessao } = useAuthStore();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (status === "autenticado") router.replace("/");
  }, [status, router]);

  async function entrar(dados: LoginInput) {
    try {
      const resp = loginRespostaSchema.parse((await api.post("/auth/login", dados)).data);
      definirSessao(resp.accessToken, resp.usuario);
      router.replace("/");
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={handleSubmit(entrar)} className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-sm">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-marca">Borracharia</h1>
          <p className="text-sm text-neutral-500">Entre para continuar</p>
        </div>
        <Campo rotulo="E-mail" erro={errors.email?.message}>
          <Input type="email" autoComplete="username" inputMode="email" {...register("email")} />
        </Campo>
        <Campo rotulo="Senha" erro={errors.senha?.message}>
          <Input type="password" autoComplete="current-password" {...register("senha")} />
        </Campo>
        <Botao type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Entrando…" : "Entrar"}</Botao>
      </form>
    </main>
  );
}
