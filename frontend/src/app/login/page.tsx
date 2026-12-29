"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginRespostaSchema, loginSchema, type LoginInput } from "@borracharia/shared";
import { toast } from "sonner";
import { CampoSenha } from "@/components/campo-senha";
import { api, mensagemDeErro, senhaVencida } from "@/lib/api-client";
import { Botao, Campo, Input } from "@/components/ui";
import { useHidratado } from "@/hooks/use-hidratado";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

export default function LoginPage() {
  const router = useRouter();
  const hidratado = useHidratado();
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
      toast.error(mensagemDeErro(e), senhaVencida(e) ? { duration: 20_000 } : undefined);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      {/* Antes de o JavaScript carregar, o navegador enviaria o formulário sozinho. O botão desabilitado impede (o Enter também);
          `post` garante que, se algo escapar, a senha não vá para a URL. */}
      <form method="post" onSubmit={handleSubmit(entrar)} className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-sm">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-marca">Borracharia</h1>
          <p className="text-sm text-neutral-500">Entre para continuar</p>
        </div>
        <Campo rotulo="E-mail" erro={errors.email?.message}>
          <Input type="email" autoComplete="username" inputMode="email" {...register("email")} />
        </Campo>
        <CampoSenha rotulo="Senha" autoComplete="current-password" erro={errors.senha?.message} {...register("senha")} />
        <Botao type="submit" className={cn("w-full", !hidratado && "disabled:opacity-100")} disabled={!hidratado || isSubmitting}>{isSubmitting ? "Entrando…" : "Entrar"}</Botao>
      </form>
    </main>
  );
}
