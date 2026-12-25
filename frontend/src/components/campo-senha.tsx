"use client";

import { forwardRef, useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./ui";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id"> & {
  rotulo: string;
  /** Diz ao gerenciador de senhas se é para preencher a atual ou guardar uma nova. */
  autoComplete: "current-password" | "new-password";
  erro?: string | undefined;
  dica?: string;
};

/** Campo de senha com o botão de mostrar e ocultar. */
export const CampoSenha = forwardRef<HTMLInputElement, Props>(({ rotulo, erro, dica, ...p }, ref) => {
  const id = useId();
  const [visivel, setVisivel] = useState(false);
  const Icone = visivel ? EyeOff : Eye;
  const ajuda = erro ?? dica;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-neutral-700">{rotulo}</label>
      <div className="relative">
        <Input
          ref={ref}
          id={id}
          type={visivel ? "text" : "password"}
          className="pr-12"
          // Visível, o campo vira texto comum: sem isto o celular corrigiria a senha ou poria maiúscula.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={erro ? true : undefined}
          aria-describedby={ajuda ? `${id}-ajuda` : undefined}
          {...p}
        />
        <button
          type="button"
          onClick={() => setVisivel((v) => !v)}
          aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
          aria-controls={id}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-xl text-neutral-600 active:bg-neutral-100"
        >
          <Icone aria-hidden className="size-5" />
        </button>
      </div>
      {ajuda ? <span id={`${id}-ajuda`} className={erro ? "block text-xs font-medium text-red-600" : "block text-xs text-neutral-500"}>{ajuda}</span> : null}
    </div>
  );
});
CampoSenha.displayName = "CampoSenha";
