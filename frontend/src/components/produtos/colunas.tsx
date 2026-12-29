import Link from "@/components/link";
import { Check } from "lucide-react";
import type { Categoria, Produto } from "@borracharia/shared";
import type { Coluna } from "@/components/tabela-planilha";
import { Selo } from "@/components/ui";
import { campoDaColuna, situacaoDaCelula } from "@/lib/edicao-produtos";
import { faltasRestantes, type LinhaProduto } from "@/lib/linhas-produto";
import { colunasDasCategorias } from "@/lib/produtos-tabela";
import { cn } from "@/lib/utils";

export const COLUNA_FALTAS = "faltas";

/** Selo só para o que pede ação; estoque normal não ganha nada. */
export function SeloEstoque({ p }: { p: Pick<Produto, "saldo" | "estoqueMinimo"> }) {
  if (p.saldo <= 0) return <Selo tom="perigo">Zerado</Selo>;
  if (p.saldo <= p.estoqueMinimo) return <Selo tom="alerta">Baixo</Selo>;
  return null;
}

function CelulaFaltas({ p }: { p: LinhaProduto }) {
  const faltas = faltasRestantes(p);
  if (faltas.length === 0) return <span className="inline-flex items-center gap-1 text-emerald-700"><Check aria-hidden className="size-4" /> Falta só salvar</span>;
  const texto = faltas.map((f) => f.rotulo).join(", ");
  return <span title={texto} className="block max-w-52 truncate text-neutral-600">{texto}</span>;
}

/**
 * Colunas da tabela de produtos. O que se consulta e preenche mais (estoque, custo, preço) vem logo depois do
 * nome; os atributos próprios da categoria fecham a linha. `categorias` nulo = aba "Todos": só as colunas comuns.
 */
export function montarColunas({ categorias, porId, ehDono, incompletos, href }: {
  categorias: readonly Categoria[] | null;
  /** Todas as categorias: cada linha é editada com as definições da própria categoria. */
  porId: ReadonlyMap<string, Categoria>;
  ehDono: boolean;
  incompletos: boolean;
  href: (p: Produto) => string;
}): Array<Coluna<LinhaProduto>> {
  const editavel = (c: Coluna<LinhaProduto>): Coluna<LinhaProduto> => ({
    ...c,
    edicao: (p) => {
      const campo = campoDaColuna(c.chave, porId.get(p.categoriaId));
      return campo && { ...situacaoDaCelula(p, p.pendente, campo), rotulo: `${campo.rotulo} de ${p.nome}` };
    },
  });
  const nome: Coluna<LinhaProduto> = {
    chave: "nome", rotulo: "Produto", tipo: "texto", longa: true, valor: (p) => p.nome,
    render: (p) => (
      <Link href={href(p)} title={p.nome} className="flex min-h-10 items-center rounded font-medium [@media(pointer:coarse)]:min-h-11 text-neutral-900 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca">
        <span className="line-clamp-2">{p.nome}</span>
      </Link>
    ),
  };
  const faltas: Coluna<LinhaProduto> = {
    chave: COLUNA_FALTAS, rotulo: "O que falta", tipo: "texto",
    valor: (p) => p.faltas.map((f) => f.rotulo).join(", "),
    valores: (p) => p.faltas.map((f) => f.rotulo),
    render: (p) => <CelulaFaltas p={p} />,
  };
  const estoque: Coluna<LinhaProduto> = {
    chave: "estoque", rotulo: "Estoque", tipo: "numero", valor: (p) => p.saldo,
    render: (p) => <span className="inline-flex items-center gap-2"><SeloEstoque p={p} /><span className={cn("font-semibold", p.saldo <= 0 && "text-red-700")}>{p.saldo}</span></span>,
  };
  const minimo = editavel({ chave: "minimo", rotulo: "Mínimo", tipo: "numero", valor: (p) => p.estoqueMinimo });
  const preco = editavel({ chave: "preco", rotulo: "Preço", tipo: "moeda", valor: (p) => p.precoTabela });
  const custo = editavel({ chave: "custo", rotulo: "Custo", tipo: "moeda", valor: (p) => p.custo });
  const margem: Coluna<LinhaProduto> = { chave: "margem", rotulo: "Margem", tipo: "percentual", valor: (p) => p.margem };

  const proprias: Array<Coluna<LinhaProduto>> = categorias ? colunasDasCategorias(categorias) : [{ chave: "categoria", rotulo: "Categoria", tipo: "texto", valor: (p) => p.categoria }];
  const medida = proprias.filter((c) => c.chave === "medida");
  const resto = proprias.filter((c) => c.chave !== "medida").map((c) => (c.chave.startsWith("attr:") ? editavel(c) : c));

  if (incompletos) return [nome, faltas, estoque, custo, preco, ...resto, ...medida, minimo];
  return [nome, ...medida, ...(categorias ? [] : resto), estoque, minimo, ...(ehDono ? [custo, preco, margem] : [preco]), ...(categorias ? resto : [])];
}
