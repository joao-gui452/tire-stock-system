import type { Categoria, Produto } from "@borracharia/shared";
import { faltasDoProduto, type Falta } from "./cadastros-incompletos";
import type { Pendencias, ProdutoPendente } from "./edicao-produtos";

/** Produto como as listas usam: com o que falta no cadastro e as alterações ainda não salvas. */
export type LinhaProduto = Produto & { faltas: Falta[]; pendente?: ProdutoPendente | undefined };

export function comFaltas(produtos: readonly Produto[], porId: ReadonlyMap<string, Categoria>): LinhaProduto[] {
  return produtos.map((p) => ({ ...p, faltas: faltasDoProduto(p, porId.get(p.categoriaId)) }));
}

/** Só a linha com alteração vira um objeto novo: a tabela não redesenha as outras a cada tecla Enter. */
export function comPendencias(linhas: readonly LinhaProduto[], pendencias: Pendencias): LinhaProduto[] {
  return linhas.map((l) => { const pendente = pendencias[l.id]; return pendente ? { ...l, pendente } : l; });
}

/** Faltas que continuam em aberto, descontando o que já foi digitado sem erro. */
export function faltasRestantes(l: LinhaProduto): Falta[] {
  return l.faltas.filter((f) => { const c = l.pendente?.celulas[f.chave]; return !c || c.erro !== null || c.para === null; });
}

/** "preço, custo e aro" */
export function listarFaltas(faltas: readonly Falta[]): string {
  const nomes = faltas.map((f) => f.rotulo.toLocaleLowerCase("pt-BR"));
  return nomes.length < 2 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}
