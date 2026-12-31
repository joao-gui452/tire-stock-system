"use client";

import Link from "@/components/link";
import type { CaracteristicasProduto, Categoria } from "@borracharia/shared";
import { SeloEstoque } from "@/components/produtos/colunas";
import { campoDaColuna, situacaoDaCelula } from "@/lib/edicao-produtos";
import { faltasRestantes, listarFaltas, type LinhaProduto } from "@/lib/linhas-produto";
import { atributosParaExibir } from "@/lib/produto-atributos";
import { cn } from "@/lib/utils";

const DA_MEDIDA = new Set(["largura", "perfil", "aro"]);

/** Medida do pneu ou os atributos da categoria, em uma linha ("175/70 R13", "60 A, Moura"). */
export function resumoDoProduto(p: Omit<CaracteristicasProduto, "categoriaId">, categoria: Categoria | undefined): string {
  const atributos = atributosParaExibir(categoria?.atributos ?? [], p.atributos).filter((a) => !p.medida || !DA_MEDIDA.has(a.chave));
  return [p.medida, ...atributos.map((a) => a.texto)].filter(Boolean).join(", ") || p.categoria;
}

/** Produto na lista do celular. Com `aoCompletar`, tocar abre a folha dos campos que faltam; sem, abre o produto. */
export function CartaoProduto({ p, categoria, href, aoCompletar }: { p: LinhaProduto; categoria: Categoria | undefined; href: string; aoCompletar?: (() => void) | undefined }) {
  const campoPreco = campoDaColuna("preco", undefined);
  const preco = campoPreco ? situacaoDaCelula(p, p.pendente, campoPreco) : null;
  const faltas = aoCompletar ? faltasRestantes(p) : [];
  const classe = "toque flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left outline-none active:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca";
  const conteudo = (
    <>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium leading-snug text-neutral-900">{p.nome}</span>
        <span className="mt-0.5 line-clamp-2 text-sm text-neutral-500">{resumoDoProduto(p, categoria)}{!p.pendente && faltas.length > 0 ? `. Falta ${listarFaltas(faltas)}` : ""}</span>
        {p.pendente
          ? <span className="mt-1 block text-sm font-medium text-amber-800">{faltas.length > 0 ? `Alterado. Ainda falta ${listarFaltas(faltas)}` : "Alterado, falta salvar"}</span>
          : null}
      </span>
      <span className="flex shrink-0 flex-col items-end tabular-nums">
        <span className={cn(preco?.mostrar ? "font-semibold text-neutral-900" : "text-sm leading-6 text-neutral-500")}>{preco?.mostrar || "Sem preço"}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-sm text-neutral-600"><SeloEstoque p={p} />{p.saldo > 0 ? `${p.saldo} em estoque` : null}</span>
      </span>
    </>
  );
  return aoCompletar
    ? <button type="button" onClick={aoCompletar} className={classe}>{conteudo}</button>
    : <Link href={href} className={classe}>{conteudo}</Link>;
}
