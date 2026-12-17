import type { CandidatoProduto, CompraItemInput, LinhaInterpretada, StatusLinhaCompra } from "@borracharia/shared";

/** Linha da prévia, editável na tela antes de confirmar a entrada. */
export interface LinhaEditavel {
  chave: string;
  textoOriginal: string;
  status: StatusLinhaCompra;
  quantidadeAssumida: boolean;
  produtoId: string | null;
  produtoNome: string | null;
  saldo: number | null;
  /** Custo cadastrado hoje (referência para o dono). */
  custoAtual: number | null;
  quantidade: number;
  custoUnitario: number | null;
  alternativas: CandidatoProduto[];
  /** Linha ambígua só libera a confirmação depois que o usuário confere/escolhe. */
  conferida: boolean;
}

export function daPrevia(linhas: LinhaInterpretada[]): LinhaEditavel[] {
  return linhas.map((l, i) => ({
    chave: `${l.linha}-${i}`,
    textoOriginal: l.textoOriginal,
    status: l.status,
    quantidadeAssumida: l.quantidadeAssumida,
    produtoId: l.melhor?.produtoId ?? null,
    produtoNome: l.melhor?.nome ?? null,
    saldo: l.melhor?.saldo ?? null,
    custoAtual: l.melhor?.custo ?? null,
    quantidade: l.quantidade,
    custoUnitario: l.custoUnitario,
    alternativas: l.melhor ? [l.melhor, ...l.alternativas] : l.alternativas,
    conferida: l.status === "RESOLVIDA",
  }));
}

export function pendencias(linhas: LinhaEditavel[]): { semProduto: number; naoConferidas: number; quantidadeInvalida: number } {
  return {
    semProduto: linhas.filter((l) => l.produtoId === null).length,
    naoConferidas: linhas.filter((l) => l.produtoId !== null && !l.conferida).length,
    quantidadeInvalida: linhas.filter((l) => !Number.isInteger(l.quantidade) || l.quantidade < 1).length,
  };
}

export const podeConfirmar = (linhas: LinhaEditavel[]): boolean => {
  const p = pendencias(linhas);
  return linhas.length > 0 && p.semProduto === 0 && p.naoConferidas === 0 && p.quantidadeInvalida === 0;
};

/** O servidor recusa produto repetido: aqui somamos as quantidades das linhas do mesmo produto. */
export function juntarPorProduto(linhas: LinhaEditavel[], podeInformarCusto: boolean): CompraItemInput[] {
  const porProduto = new Map<string, CompraItemInput>();
  for (const l of linhas) {
    if (!l.produtoId) continue;
    const custo = podeInformarCusto ? l.custoUnitario : null;
    const existente = porProduto.get(l.produtoId);
    if (existente) {
      existente.quantidade += l.quantidade;
      if (custo !== null) existente.custoUnitario = custo;
    } else {
      porProduto.set(l.produtoId, { produtoId: l.produtoId, quantidade: l.quantidade, custoUnitario: custo });
    }
  }
  return [...porProduto.values()];
}

export function repetidos(linhas: LinhaEditavel[]): number {
  const ids = linhas.map((l) => l.produtoId).filter((x): x is string => x !== null);
  return ids.length - new Set(ids).size;
}

export function totais(itens: CompraItemInput[]): { produtos: number; unidades: number; valor: number } {
  return {
    produtos: itens.length,
    unidades: itens.reduce((s, i) => s + i.quantidade, 0),
    valor: Math.round(itens.reduce((s, i) => s + i.quantidade * (i.custoUnitario ?? 0), 0) * 100) / 100,
  };
}
