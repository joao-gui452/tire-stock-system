/**
 * O que o FUNCIONÁRIO pode ver. Custo, margem e lucro são só do DONO: saem da RESPOSTA da API, porque esconder
 * só na tela não protege (a resposta aparece nas ferramentas do navegador). Toda rota que devolve um destes
 * tipos passa por aqui; o teste da matriz de permissões (matriz.integracao.test.ts) confere.
 */
import type { CandidatoProduto, ClienteDetalhe, Compra, CompraPrevia, CompraResumo, Movimento, Papel, Produto, Venda, VendaResumo } from "@borracharia/shared";
import { ErroProibido } from "../lib/erros.js";

type Leitor = { papel: Papel } | null;
const veCusto = (u: Leitor): boolean => u?.papel === "DONO";

export const verProduto = (u: Leitor, p: Produto): Produto =>
  veCusto(u) ? p : { ...p, custo: null, margem: null, pendencias: p.pendencias.filter((x) => x !== "CUSTO") };

/** O preço de uma VENDA é o que o cliente pagou; nos outros movimentos é o que a loja pagou, ou seja, custo. */
export const verMovimento = (u: Leitor, m: Movimento): Movimento => (veCusto(u) || m.tipo === "VENDA" ? m : { ...m, precoUnitario: null });

export const verVendaResumo = <V extends VendaResumo>(u: Leitor, v: V): V => (veCusto(u) ? v : { ...v, lucro: null, itensSemCusto: 0 });

export const verVenda = (u: Leitor, v: Venda): Venda =>
  veCusto(u) ? v : { ...v, lucro: null, itensSemCusto: 0, itens: v.itens.map((i) => ({ ...i, custo: null })) };

export const verCliente = (u: Leitor, c: ClienteDetalhe): ClienteDetalhe => ({ ...c, compras: c.compras.map((v) => verVendaResumo(u, v)) });

export const verCompraResumo = (u: Leitor, c: CompraResumo): CompraResumo => (veCusto(u) ? c : { ...c, valorTotal: null });

/** O texto colado pelo dono pode ter o custo escrito ("5x óleo @ 18,90"). */
export const verCompra = (u: Leitor, c: Compra): Compra =>
  veCusto(u) ? c : { ...c, valorTotal: null, textoOriginal: null, itens: c.itens.map((i) => ({ ...i, custoUnitario: null, custoAnterior: null })) };

export function verPrevia(u: Leitor, p: CompraPrevia): CompraPrevia {
  if (veCusto(u)) return p;
  const semCusto = (c: CandidatoProduto): CandidatoProduto => ({ ...c, custo: null });
  return { linhas: p.linhas.map((l) => ({ ...l, melhor: l.melhor && semCusto(l.melhor), alternativas: l.alternativas.map(semCusto) })) };
}

/**
 * Funcionário não informa custo em compra, nem o igual ao cadastrado: aceitar só o valor certo deixaria
 * descobrir o custo por tentativa.
 */
export function exigirSemCusto(u: Leitor, itens: readonly { custoUnitario: number | null }[]): void {
  if (!veCusto(u) && itens.some((i) => i.custoUnitario !== null)) {
    throw new ErroProibido("Só o dono pode informar o custo: deixe o custo em branco ou peça ao dono");
  }
}
