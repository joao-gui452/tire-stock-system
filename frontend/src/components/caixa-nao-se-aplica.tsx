import { TEXTO_NAO_SE_APLICA } from "@/lib/tabela-planilha";

/** Dispensa uma característica que não serve para o produto (ex.: 185 R14 não tem perfil). Fica embaixo do campo. */
export function CaixaNaoSeAplica({ rotulo, marcada, onMudar }: { rotulo: string; marcada: boolean; onMudar: (marcada: boolean) => void }) {
  return (
    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 pr-2 text-sm text-neutral-600">
      <input type="checkbox" aria-label={`${rotulo}: não se aplica`} className="size-5 shrink-0 accent-marca" checked={marcada} onChange={(e) => onMudar(e.target.checked)} />
      {TEXTO_NAO_SE_APLICA}
    </label>
  );
}
