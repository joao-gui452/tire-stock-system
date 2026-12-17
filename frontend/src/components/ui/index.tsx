import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variante = "primario" | "secundario" | "perigo" | "fantasma";
const VARIANTES: Record<Variante, string> = {
  primario: "bg-marca text-white active:bg-marca-escuro",
  secundario: "bg-white text-neutral-900 border border-neutral-300 active:bg-neutral-100",
  perigo: "bg-red-600 text-white active:bg-red-700",
  fantasma: "text-neutral-700 active:bg-neutral-200",
};

export const Botao = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante }>(
  ({ className, variante = "primario", type = "button", ...p }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn("inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition disabled:opacity-50", VARIANTES[variante], className)}
      {...p}
    />
  ),
);
Botao.displayName = "Botao";

const CAMPO = "min-h-12 w-full rounded-xl border border-neutral-300 bg-white px-3 text-neutral-900 placeholder:text-neutral-400 focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/30";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(CAMPO, className)} {...p} />
));
Input.displayName = "Input";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(CAMPO, className)} {...p} />
));
Select.displayName = "Select";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(CAMPO, "min-h-24 py-2", className)} {...p} />
));
Textarea.displayName = "Textarea";

export function Campo({ rotulo, erro, dica, children }: { rotulo: string; erro?: string | undefined; dica?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-neutral-700">{rotulo}</span>
      {children}
      {dica && !erro ? <span className="block text-xs text-neutral-500">{dica}</span> : null}
      {erro ? <span className="block text-xs font-medium text-red-600">{erro}</span> : null}
    </label>
  );
}

export function Cartao({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm", className)}>{children}</div>;
}

const TONS = { neutro: "bg-neutral-100 text-neutral-700", alerta: "bg-amber-100 text-amber-800", perigo: "bg-red-100 text-red-700", ok: "bg-emerald-100 text-emerald-700" } as const;
export function Selo({ tom = "neutro", children }: { tom?: keyof typeof TONS; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold", TONS[tom])}>{children}</span>;
}

/** Folha deslizante: sobe do rodapé no celular, vira modal central no desktop. */
export function Folha({ aberta, titulo, onFechar, children }: { aberta: boolean; titulo: string; onFechar: () => void; children: ReactNode }) {
  if (!aberta) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:items-center" onClick={onFechar} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="pb-seguro max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 md:max-w-lg md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{titulo}</h2>
          <Botao variante="fantasma" className="min-h-10 px-3" onClick={onFechar} aria-label="Fechar">✕</Botao>
        </div>
        {children}
      </div>
    </div>
  );
}
