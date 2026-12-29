"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { primeiraSenhaSchema, SENHA_MIN_CHARS } from "@borracharia/shared";
import { toast } from "sonner";
import { z } from "zod";
import { CampoSenha } from "@/components/campo-senha";
import { Botao } from "@/components/ui";
import { useSair } from "@/hooks/use-sair";
import { criarPrimeiraSenha, mensagemDeErro, senhaVencida } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth-store";

const formularioSchema = primeiraSenhaSchema
  .extend({ repetida: z.string().min(1, "Repita a senha") })
  .refine((d) => d.repetida === "" || d.senha === d.repetida, { path: ["repetida"], message: "As senhas não são iguais" });
type Formulario = z.infer<typeof formularioSchema>;

/** Primeiro acesso: troca a senha provisória pela definitiva. Depois disso esta página só leva ao início. */
export default function CriarSenhaPage() {
  const router = useRouter();
  const sair = useSair();
  const { status, usuario } = useAuthStore();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Formulario>({ resolver: zodResolver(formularioSchema) });
  const aberta = status === "autenticado" && usuario?.senhaProvisoria === true;

  useEffect(() => {
    if (status === "anonimo") router.replace("/login");
    else if (status === "autenticado" && !aberta) router.replace("/");
  }, [status, aberta, router]);

  async function criar({ senha }: Formulario) {
    toast.dismiss(); // o aviso da tentativa anterior já não vale
    try {
      await criarPrimeiraSenha(senha); // a sessão nova já chega sem a marca de provisória, e o efeito acima leva ao início
      toast.success("Senha criada. Use a nova na próxima vez que entrar.");
    } catch (e) {
      toast.error(mensagemDeErro(e), { duration: 10_000 });
      if (senhaVencida(e)) await sair();
    }
  }

  if (!aberta) return <div className="grid min-h-dvh place-items-center text-neutral-500">Carregando…</div>;

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form method="post" onSubmit={handleSubmit(criar)} noValidate className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-sm">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-extrabold text-marca">Crie sua senha</h1>
          <p className="text-sm text-neutral-600">A senha que você recebeu só serve para entrar pela primeira vez. Escolha a sua, que só você vai saber.</p>
        </div>
        {/* Visível para a pessoa conferir, e é daqui que o gerenciador de senhas tira o usuário. */}
        <label className="block">
          <span className="text-sm font-medium text-neutral-700">Você entra com</span>
          <input type="email" name="email" autoComplete="username" readOnly tabIndex={-1} value={usuario.email} className="w-full truncate bg-white text-neutral-900 focus:outline-none" />
        </label>
        <CampoSenha
          rotulo="Senha nova"
          autoComplete="new-password"
          dica={`Use ${SENHA_MIN_CHARS} caracteres ou mais. Uma frase curta é fácil de lembrar.`}
          erro={errors.senha?.message}
          {...register("senha")}
        />
        <CampoSenha rotulo="Repita a senha" autoComplete="new-password" erro={errors.repetida?.message} {...register("repetida")} />
        <Botao type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Salvando…" : "Criar senha e entrar"}</Botao>
        <Botao variante="fantasma" className="w-full" onClick={() => void sair()}>Sair</Botao>
      </form>
    </main>
  );
}
