import type { Categoria, Produto } from "@borracharia/shared";
import { formatarValor } from "./produto-atributos";
import { chaveAtributo } from "./produtos-tabela";

/** Regra ÚNICA de "cadastro incompleto": alimenta o número do Início e a tela /produtos/incompletos. */

/** Informação que falta. `chave` é a mesma da coluna da tabela (preco, custo ou attr:<chave>). */
export interface Falta { chave: string; rotulo: string }
export type ProdutoIncompleto = Produto & { faltas: Falta[] };

/**
 * O que falta num produto: preço, custo e cada atributo ATIVO da própria categoria sem valor (0 e "não"
 * são valores). Preço e custo vêm de `pendencias`, e não de `custo === null`: a API esconde o custo de
 * quem não pode vê-lo, e isso não é cadastro incompleto. Fornecedor e código não contam.
 */
export function faltasDoProduto(p: Produto, categoria: Categoria | undefined): Falta[] {
  return [
    ...(p.pendencias.includes("PRECO") ? [{ chave: "preco", rotulo: "Preço" }] : []),
    ...(p.pendencias.includes("CUSTO") ? [{ chave: "custo", rotulo: "Custo" }] : []),
    ...(categoria?.atributos ?? [])
      .filter((a) => a.ativo && (formatarValor(p.atributos[a.chave]) ?? "").trim() === "")
      .map((a) => ({ chave: chaveAtributo(a.chave), rotulo: a.rotulo })),
  ];
}

/** Produtos incompletos: primeiro os que têm estoque e, entre eles, os que têm mais informações faltando. */
export function produtosIncompletos(produtos: readonly Produto[], categorias: readonly Categoria[]): ProdutoIncompleto[] {
  const porId = new Map(categorias.map((c) => [c.id, c]));
  return produtos
    .map((p) => ({ ...p, faltas: faltasDoProduto(p, porId.get(p.categoriaId)) }))
    .filter((p) => p.faltas.length > 0)
    .sort((a, b) => Number(b.saldo > 0) - Number(a.saldo > 0) || b.faltas.length - a.faltas.length || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}

/** A célula desta coluna está vazia por falta de cadastro? A medida é montada com a largura e o aro. */
export function celulaEmFalta(p: ProdutoIncompleto, chaveColuna: string): boolean {
  const origens = chaveColuna === "medida" ? [chaveAtributo("largura"), chaveAtributo("aro")] : [chaveColuna];
  return p.faltas.some((f) => origens.includes(f.chave));
}

// ─── Ida e volta entre a lista e o produto ─────────────────────────────

const ORIGEM = "de";
const INCOMPLETOS = "incompletos";

const comConsulta = (caminho: string, params: URLSearchParams): string => (params.size > 0 ? `${caminho}?${params.toString()}` : caminho);

/** Link do produto a partir desta lista: leva os filtros da URL e a marca de onde a pessoa veio. */
export function hrefCompletar(id: string, consulta: string): string {
  const params = new URLSearchParams(consulta);
  params.set(ORIGEM, INCOMPLETOS);
  return comConsulta(`/produtos/${id}`, params);
}

/** Para onde o produto volta: a lista de onde a pessoa veio, com os mesmos filtros. */
export function voltaDoProduto(consulta: string): { href: string; rotulo: string; completando: boolean } {
  const params = new URLSearchParams(consulta);
  const completando = params.get(ORIGEM) === INCOMPLETOS;
  params.delete(ORIGEM);
  return completando
    ? { href: comConsulta("/produtos/incompletos", params), rotulo: "Cadastros incompletos", completando }
    : { href: comConsulta("/produtos", params), rotulo: "Produtos", completando };
}
