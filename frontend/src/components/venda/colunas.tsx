import { Plus } from "lucide-react";
import type { Categoria, Produto } from "@borracharia/shared";
import type { Coluna } from "@/components/tabela-planilha";
import { Selo } from "@/components/ui";
import { BOTAO_PASSO, Passos } from "@/components/venda/passos";
import { chaveAtributo, colunasDaAba } from "@/lib/produtos-tabela";
import { cn, formatarMoeda } from "@/lib/utils";
import { useVenda } from "@/store/venda-store";

/** Produto do catálogo com a quantidade já posta na venda (ausente = nenhuma). */
export type LinhaCatalogo = Produto & { naVenda?: number };

/** Já estão na coluna Medida. */
const NA_MEDIDA = new Set(["largura", "perfil"].map(chaveAtributo));
const { somar, tirar } = useVenda.getState();

/** Estoque e, quando não dá para pôr mais, o porquê. */
export function EstoqueNaVenda({ p, unidade = "" }: { p: LinhaCatalogo; unidade?: string }) {
  if (p.saldo <= 0) return <Selo tom="neutro">Zerado</Selo>;
  if ((p.naVenda ?? 0) >= p.saldo) return <Selo tom="alerta">Só há {p.saldo}</Selo>;
  return <>{p.saldo}{unidade}</>;
}

/**
 * Colunas do catálogo da venda. A tela pode estar virada para o cliente: custo e margem não aparecem aqui nem
 * para o dono. Como em Produtos, estoque e preço vêm logo depois do nome: se faltar largura, são os atributos que
 * rolam. `categorias` nulo = aba "Todos".
 */
export function colunasDoCatalogo(categorias: readonly Categoria[] | null): Array<Coluna<LinhaCatalogo>> {
  const proprias = colunasDaAba(categorias);
  const temMedida = proprias.some((c) => c.chave === "medida");
  const colunas: Array<Coluna<LinhaCatalogo>> = [
    { chave: "nome", rotulo: "Produto", tipo: "texto", longa: true, valor: (p) => p.nome, render: (p) => <span title={p.nome} className="line-clamp-2 font-medium">{p.nome}</span> },
    ...proprias.filter((c) => c.chave === "medida"),
    { chave: "estoque", rotulo: "Estoque", tipo: "numero", valor: (p) => p.saldo, render: (p) => <EstoqueNaVenda p={p} /> },
    { chave: "preco", rotulo: "Preço", tipo: "moeda", valor: (p) => p.precoTabela, render: (p) => (p.precoTabela === null ? <span className="text-neutral-500">Sem preço</span> : <span className="font-semibold">{formatarMoeda(p.precoTabela)}</span>) },
    ...proprias.filter((c) => c.chave !== "medida" && !(temMedida && NA_MEDIDA.has(c.chave))),
    { chave: "venda", rotulo: "Na venda", tipo: "numero", fixaNoFim: true, valor: (p) => p.naVenda ?? 0, render: (p) => <CelulaVenda p={p} /> },
  ];
  return colunas.map((c) => ({
    ...c,
    classe: (p) => cn(
      "h-12 select-none px-2 first:pl-3",
      c.longa && "w-full sm:min-w-[9.5rem]",
      p.saldo <= 0 && !p.naVenda ? "cursor-default text-neutral-500" : "text-neutral-900",
      p.naVenda && "bg-marca-claro group-hover/linha:bg-marca-claro",
    ),
  }));
}

function CelulaVenda({ p }: { p: LinhaCatalogo }) {
  return (
    <span className="flex min-w-[7.75rem] justify-end">
      {p.naVenda
        ? <Passos nome={p.nome} quantidade={p.naVenda} saldo={p.saldo} foraDoTab onTirar={() => tirar(p.id)} onSomar={() => somar(p)} />
        : p.saldo > 0 ? <button type="button" tabIndex={-1} onClick={() => somar(p)} aria-label={`Pôr na venda: ${p.nome}`} className={cn(BOTAO_PASSO, "text-marca-escuro")}><Plus aria-hidden className="size-4" /></button>
        : null}
    </span>
  );
}
