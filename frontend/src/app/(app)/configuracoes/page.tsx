"use client";

import { SECOES_CONFIGURACOES } from "@/components/secoes-configuracoes";
import { Cartao } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";

export default function ConfiguracoesPage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Configurações</h1>
      {SECOES_CONFIGURACOES.filter((s) => !s.soDono || dono).map(({ id, titulo, descricao, Conteudo }) => (
        <section key={id} aria-labelledby={`secao-${id}`}>
          <Cartao>
            <h2 id={`secao-${id}`} className="font-bold">{titulo}</h2>
            <p className="mb-3 text-sm text-neutral-500">{descricao}</p>
            <Conteudo />
          </Cartao>
        </section>
      ))}
    </div>
  );
}
