"use client";

import type { ComponentType } from "react";
import { LogOut } from "lucide-react";
import { SeletorTema } from "@/components/seletor-tema";
import { Botao } from "@/components/ui";
import { useSair } from "@/hooks/use-sair";
import { useAuthStore } from "@/store/auth-store";

interface SecaoConfiguracoes { id: string; titulo: string; descricao: string; Conteudo: ComponentType; /** Só o dono vê. */ soDono?: true }

/** Seções da tela de Configurações, na ordem em que aparecem. Seção nova = um componente e uma linha aqui. */
export const SECOES_CONFIGURACOES: readonly SecaoConfiguracoes[] = [
  { id: "aparencia", titulo: "Aparência", descricao: "Cores da tela. A escolha vale só neste aparelho.", Conteudo: Aparencia },
  { id: "minha-conta", titulo: "Minha conta", descricao: "Quem está usando o sistema agora.", Conteudo: MinhaConta },
];

function Aparencia() {
  return (
    <>
      <SeletorTema />
      <p className="mt-2 text-sm text-neutral-500">Automático acompanha o tema do aparelho.</p>
    </>
  );
}

function MinhaConta() {
  const usuario = useAuthStore((s) => s.usuario);
  const sair = useSair();
  if (!usuario) return null;
  const dados = [
    ["Nome", usuario.nome],
    ["E-mail", usuario.email],
    ["Papel", usuario.papel === "DONO" ? "Dono" : "Funcionário"],
  ] as const;
  return (
    <>
      <dl className="divide-y">
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo} className="py-2 sm:flex sm:items-baseline sm:gap-4">
            <dt className="text-sm text-neutral-500 sm:w-24 sm:shrink-0">{rotulo}</dt>
            <dd className="min-w-0 break-words font-medium">{valor}</dd>
          </div>
        ))}
      </dl>
      <Botao variante="secundario" onClick={sair} className="mt-3 w-full sm:w-auto"><LogOut className="size-5" aria-hidden /> Sair</Botao>
    </>
  );
}
