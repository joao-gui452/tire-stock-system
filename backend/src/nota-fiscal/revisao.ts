import { formatarCnpj, quantidadeEmEstoque, type ItemNota, type MetodoCasamento, type DestinoItemNota, type PendenciaNota, type ProdutoNovoNota, type StatusNota } from "@borracharia/shared";
import { custoDoItem, custoPorUnidade, paraCentavos, paraReais, variacao, type OpcoesCusto } from "./calculo.js";
import { descricaoMudou, medidaConflita, medidaDoProduto, type Apelido, type ProdutoCadastro } from "./casamento.js";

/** Regras PURAS da tela de revisão: custo, quantidade e o que ainda falta em cada linha. */

/** Maior custo unitário aceito no cadastro de produtos. */
const CUSTO_MAXIMO = 1_000_000;

export interface LinhaItemNota {
  nItem: number;
  codigoFornecedor: string;
  ean: string | null;
  eanTributavel: string | null;
  descricao: string;
  ncm: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  quantidadeTributavel: number;
  valorUnitario: number;
  valorProduto: number;
  valorDesconto: number;
  valorFrete: number;
  valorSeguro: number;
  valorOutras: number;
  valorIpi: number;
  valorSt: number;
  compoeTotal: boolean;
  destino: DestinoItemNota;
  metodo: MetodoCasamento | null;
  produtoId: string | null;
  produtoNovo: ProdutoNovoNota | null;
  motivoIgnorar: string | null;
  fatorConversao: number;
  fatorConferido: boolean;
  custoConferidoDe: number | null;
  custoConferidoPara: number | null;
  quantidadeFinal: number | null;
  custoFinal: number | null;
  custoAnterior: number | null;
}

export interface ProdutoDaNota extends ProdutoCadastro { ativo: boolean }

export interface ContextoRevisao {
  status: StatusNota;
  opcoes: OpcoesCusto;
  produtos: ReadonlyMap<string, ProdutoDaNota>;
  apelidos: ReadonlyMap<string, Apelido>;
  /** Nomes (minúsculos, sem espaço nas pontas) que já existem no cadastro, para o produto novo. */
  nomesUsados: ReadonlySet<string>;
  /** Variação de custo em % que exige conferência. */
  variacaoMaximaPct: number;
}

export const chaveNomeProduto = (nome: string): string => nome.trim().toLowerCase();
const numeroBr = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Linhas do mesmo destino viram UM lançamento: soma quantidades e custos e só então divide. */
const chaveGrupo = (l: LinhaItemNota): string => (l.destino === "PRODUTO" ? `p:${l.produtoId}` : `n:${l.nItem}`);

export const custoCentavos = (l: LinhaItemNota, o: OpcoesCusto): number =>
  custoDoItem({
    valorProduto: paraCentavos(l.valorProduto), valorDesconto: paraCentavos(l.valorDesconto), valorFrete: paraCentavos(l.valorFrete),
    valorSeguro: paraCentavos(l.valorSeguro), valorOutras: paraCentavos(l.valorOutras), valorIpi: paraCentavos(l.valorIpi), valorSt: paraCentavos(l.valorSt),
  }, o);

export interface Grupo { linhas: LinhaItemNota[]; quantidade: number; custoUnitario: number | null }

/** Grupos que entram no estoque. Linha com quantidade que não fecha fica de fora (é pendência). */
export function agrupar(linhas: readonly LinhaItemNota[], o: OpcoesCusto): Map<string, Grupo> {
  const somas = new Map<string, { linhas: LinhaItemNota[]; quantidade: number; centavos: number }>();
  for (const l of linhas) {
    if (l.destino !== "PRODUTO" && l.destino !== "NOVO") continue;
    const quantidade = quantidadeEmEstoque(l.quantidade, l.fatorConversao);
    if (quantidade === null) continue;
    const g = somas.get(chaveGrupo(l)) ?? { linhas: [], quantidade: 0, centavos: 0 };
    g.linhas.push(l);
    g.quantidade += quantidade;
    g.centavos += custoCentavos(l, o);
    somas.set(chaveGrupo(l), g);
  }
  return new Map([...somas].map(([k, g]) => {
    const c = custoPorUnidade(g.centavos, g.quantidade);
    return [k, { linhas: g.linhas, quantidade: g.quantidade, custoUnitario: c === null ? null : paraReais(c) }];
  }));
}

function pendenciasDaLinha(l: LinhaItemNota, x: { quantidade: number | null; custoNovo: number | null; variacao: number | null; produto: ProdutoDaNota | undefined }, ctx: ContextoRevisao): PendenciaNota[] {
  if (l.destino === "IGNORADO") return [];
  if (l.destino === "PENDENTE") return [{ codigo: "DESTINO", mensagem: "Escolha o produto, crie um novo ou ignore o item" }];
  const p: PendenciaNota[] = [];
  if (l.destino === "PRODUTO" && !x.produto?.ativo) p.push({ codigo: "PRODUTO", mensagem: "O produto escolhido foi desativado: escolha outro" });
  if (l.destino === "NOVO" && l.produtoNovo && ctx.nomesUsados.has(chaveNomeProduto(l.produtoNovo.nome))) {
    p.push({ codigo: "PRODUTO", mensagem: `Já existe um produto chamado "${l.produtoNovo.nome}": escolha-o na lista ou mude o nome` });
  }
  if (!l.fatorConferido) p.push({ codigo: "FATOR", mensagem: `Confirme quantas unidades do estoque vêm em cada ${l.unidade}` });
  else if (x.quantidade === null) p.push({ codigo: "QUANTIDADE", mensagem: `${numeroBr.format(l.quantidade)} ${l.unidade} × ${numeroBr.format(l.fatorConversao)} não dá uma quantidade inteira válida: ajuste o fator` });
  if (x.custoNovo !== null && x.custoNovo > CUSTO_MAXIMO) p.push({ codigo: "CUSTO", mensagem: "O custo por unidade passa do limite do cadastro: confira o fator" });
  else if (x.variacao !== null && Math.abs(x.variacao) * 100 > ctx.variacaoMaximaPct) {
    const conferido = l.custoConferidoDe === x.produto?.custo && l.custoConferidoPara === x.custoNovo;
    if (!conferido) p.push({ codigo: "CUSTO", mensagem: `O custo muda de ${moeda.format(x.produto?.custo ?? 0)} para ${moeda.format(x.custoNovo ?? 0)}: confira` });
  }
  return p;
}

function avisosDaLinha(l: LinhaItemNota, produto: ProdutoDaNota | undefined, ctx: ContextoRevisao, codigosAmbiguos: ReadonlySet<string>): string[] {
  if (l.destino === "IGNORADO" || l.destino === "PENDENTE") return [];
  const a: string[] = [];
  if (produto && medidaConflita(l.descricao, produto)) a.push(`A medida da nota é diferente da medida do produto (${medidaDoProduto(produto)}).`);
  const apelido = ctx.apelidos.get(l.codigoFornecedor);
  if (l.metodo === "APELIDO" && apelido) {
    if (descricaoMudou(apelido.descricao, l.descricao)) a.push(`Este código do fornecedor antes vinha como "${apelido.descricao}". Confira se ainda é o mesmo produto.`);
    if (apelido.unidade !== l.unidade) a.push(`Este código antes vinha em ${apelido.unidade} e agora vem em ${l.unidade}.`);
  }
  if (l.destino === "NOVO" && l.produtoNovo?.precoTabela === null) a.push("Sem preço de venda: ao vender, o sistema vai pedir o preço e um motivo.");
  if (codigosAmbiguos.has(l.codigoFornecedor)) a.push("O fornecedor usa este mesmo código em produtos diferentes: a escolha não será lembrada na próxima nota.");
  return a;
}

/** Códigos do fornecedor que, nesta nota, apontam para mais de um destino (não dá para aprender). */
export function codigosAmbiguos(linhas: readonly LinhaItemNota[]): Set<string> {
  const destinos = new Map<string, Set<string>>();
  for (const l of linhas) {
    if (l.destino !== "PRODUTO" && l.destino !== "NOVO") continue;
    const s = destinos.get(l.codigoFornecedor) ?? new Set<string>();
    s.add(`${chaveGrupo(l)}|${l.fatorConversao}|${l.unidade}`);
    destinos.set(l.codigoFornecedor, s);
  }
  return new Set([...destinos].filter(([, s]) => s.size > 1).map(([c]) => c));
}

export function revisarItens(linhas: readonly LinhaItemNota[], ctx: ContextoRevisao): ItemNota[] {
  const aberta = ctx.status === "PENDENTE";
  const grupos = agrupar(linhas, ctx.opcoes);
  const ambiguos = codigosAmbiguos(linhas);
  return linhas.map((l) => {
    const produto = l.produtoId ? ctx.produtos.get(l.produtoId) : undefined;
    const ignorado = l.destino === "IGNORADO";
    const quantidade = ignorado ? null : quantidadeEmEstoque(l.quantidade, l.fatorConversao);
    const centavos = custoCentavos(l, ctx.opcoes);
    const unitario = quantidade === null ? null : custoPorUnidade(centavos, quantidade);
    const custoNovo = aberta ? (grupos.get(chaveGrupo(l))?.custoUnitario ?? null) : l.custoFinal;
    const custoAntes = aberta ? (l.destino === "PRODUTO" ? (produto?.custo ?? null) : null) : l.custoAnterior;
    const mudou = variacao(custoAntes, custoNovo);
    return {
      nItem: l.nItem, codigoFornecedor: l.codigoFornecedor, ean: l.ean, descricao: l.descricao, ncm: l.ncm, cfop: l.cfop, unidade: l.unidade,
      quantidade: l.quantidade, valorUnitario: l.valorUnitario, valorProduto: l.valorProduto, valorDesconto: l.valorDesconto,
      valorFrete: paraReais(paraCentavos(l.valorFrete) + paraCentavos(l.valorSeguro) + paraCentavos(l.valorOutras)),
      valorIpi: l.valorIpi, valorSt: l.valorSt,
      destino: l.destino, metodo: l.metodo,
      produto: produto ? { id: produto.id, nome: produto.nome, saldo: produto.saldo, custo: produto.custo, medida: medidaDoProduto(produto) } : null,
      produtoNovo: l.produtoNovo, motivoIgnorar: l.motivoIgnorar, fator: l.fatorConversao, fatorConferido: l.fatorConferido,
      quantidadeEstoque: aberta ? quantidade : l.quantidadeFinal,
      custoTotal: paraReais(centavos),
      custoUnitario: unitario === null ? null : paraReais(unitario),
      custoNovo, variacaoCusto: mudou, custoAnterior: l.custoAnterior,
      pendencias: aberta ? pendenciasDaLinha(l, { quantidade, custoNovo, variacao: mudou, produto }, ctx) : [],
      avisos: aberta ? avisosDaLinha(l, produto, ctx, ambiguos) : [],
    };
  });
}

/** Avisos da nota inteira. */
export function avisosDaNota(n: { destinatarioConferido: boolean; destinatarioNome: string | null; destinatarioDocumento: string | null; valorTotal: number }, linhas: readonly LinhaItemNota[]): string[] {
  const a: string[] = [];
  if (!n.destinatarioConferido) {
    const para = [n.destinatarioNome, n.destinatarioDocumento ? formatarCnpj(n.destinatarioDocumento) : null].filter(Boolean).join(", ");
    a.push(`Não foi possível conferir se a nota é para a loja, porque o CNPJ da loja não está configurado.${para ? ` Ela foi emitida para: ${para}.` : ""}`);
  }
  const soma = linhas.filter((l) => l.compoeTotal).reduce((s, l) => s + custoCentavos(l, { incluirFrete: true, incluirIpi: true, incluirSt: true }), 0);
  const diferenca = paraCentavos(n.valorTotal) - soma;
  if (diferenca !== 0) a.push(`A soma dos itens é diferente do total da nota em ${moeda.format(paraReais(Math.abs(diferenca)))}. Pode ser um imposto ou desconto que o sistema não separa: confira os custos.`);
  return a;
}
