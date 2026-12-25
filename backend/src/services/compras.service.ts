import type { Compra, CompraConfirmar, CompraPrevia, CompraResumo } from "@borracharia/shared";
import { registrarAuditoria } from "../lib/audit.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroNaoEncontrado, ErroProibido, ErroRegraNegocio } from "../lib/erros.js";
import { casar } from "./compras.casamento.js";
import { interpretarTexto } from "./compras.parser.js";
import { registrarMovimentos } from "./estoque.service.js";
import { listarProdutos } from "./produto.service.js";

/** Prévia: interpreta o texto e casa cada linha com o cadastro. NÃO grava nada. */
export async function interpretarCompra(texto: string): Promise<CompraPrevia> {
  const produtos = (await listarProdutos({})).map((p) => ({ id: p.id, nome: p.nome, saldo: p.saldo, custo: p.custo }));
  const linhas = interpretarTexto(texto).map((l) => {
    const { status, melhor, alternativas } = casar(l.termo, produtos);
    return {
      linha: l.linha,
      textoOriginal: l.textoOriginal,
      termo: l.termo,
      quantidade: l.quantidade,
      quantidadeAssumida: l.quantidadeAssumida,
      custoUnitario: l.custoUnitario,
      status,
      melhor,
      alternativas,
    };
  });
  return { linhas };
}

interface LinhaResumo {
  id: string;
  numero: number;
  criadoEm: Date;
  usuarioNome: string | null;
  fornecedorNome: string | null;
  motivo: string;
  textoOriginal: string | null;
  qtdItens: number;
  totalUnidades: number;
  valorTotal: number;
}

const SELECT_RESUMO = (tx: Tx | typeof sql) => tx`
  SELECT c.id, c.numero, c.criado_em, u.nome AS usuario_nome, f.nome AS fornecedor_nome, c.motivo, c.texto_original,
         COUNT(i.id)::int AS qtd_itens,
         COALESCE(SUM(i.quantidade), 0)::int AS total_unidades,
         COALESCE(SUM(i.quantidade * i.custo_unitario), 0)::numeric(14,2) AS valor_total
  FROM compra c
  LEFT JOIN usuario u ON u.id = c.usuario_id
  LEFT JOIN fornecedor f ON f.id = c.fornecedor_id
  LEFT JOIN compra_item i ON i.compra_id = c.id
`;
const GROUP_RESUMO = (tx: Tx | typeof sql) => tx`GROUP BY c.id, u.nome, f.nome`;

const paraResumo = (l: LinhaResumo): CompraResumo => ({
  id: l.id,
  numero: l.numero,
  criadoEm: l.criadoEm.toISOString(),
  usuarioNome: l.usuarioNome,
  fornecedorNome: l.fornecedorNome,
  motivo: l.motivo,
  qtdItens: l.qtdItens,
  totalUnidades: l.totalUnidades,
  valorTotal: Number(l.valorTotal),
});

export async function listarCompras(limite = 100): Promise<CompraResumo[]> {
  const linhas = await sql<LinhaResumo[]>`
    ${SELECT_RESUMO(sql)} ${GROUP_RESUMO(sql)} ORDER BY c.criado_em DESC, c.numero DESC LIMIT ${limite}
  `;
  return linhas.map(paraResumo);
}

export async function obterCompra(id: string, tx: Tx | typeof sql = sql): Promise<Compra> {
  const [l] = await tx<LinhaResumo[]>`${SELECT_RESUMO(tx)} WHERE c.id = ${id} ${GROUP_RESUMO(tx)}`;
  if (!l) throw new ErroNaoEncontrado("Compra");
  const itens = await tx<Compra["itens"]>`
    SELECT i.produto_id, p.nome AS produto_nome, i.quantidade, i.custo_unitario, i.custo_anterior
    FROM compra_item i JOIN produto p ON p.id = i.produto_id
    WHERE i.compra_id = ${id} ORDER BY i.id
  `;
  return { ...paraResumo(l), textoOriginal: l.textoOriginal, itens };
}

export async function confirmarCompra(input: CompraConfirmar, usuario: { id: string; papel: string }): Promise<Compra> {
  return sql.begin((tx) => lancarCompra(tx, input, usuario, "compra")) as Promise<Compra>;
}

/**
 * Lança a compra DENTRO de uma transação já aberta (lista de compras ou nota fiscal): grava a compra,
 * os itens, os movimentos COMPRA (via `registrarMovimentos`) e, quando o custo pago difere do cadastro, atualiza o custo do produto
 * com auditoria (mesmo motivo). Só o DONO pode mudar custo (igual à edição de produto).
 */
export async function lancarCompra(tx: Tx, input: CompraConfirmar, usuario: { id: string; papel: string }, origem: "compra" | "nfe"): Promise<Compra> {
  if (input.fornecedorId) {
    const [f] = await tx`SELECT id FROM fornecedor WHERE id = ${input.fornecedorId} AND ativo`;
    if (!f) throw new ErroNaoEncontrado("Fornecedor");
  }

  await registrarMovimentos(
    tx,
    input.itens.map((i) => ({ produtoId: i.produtoId, tipo: "COMPRA" as const, quantidade: i.quantidade, precoUnitario: i.custoUnitario })),
    { motivo: input.motivo, usuarioId: usuario.id, origem },
  );

  // Produtos já estão travados (FOR UPDATE) por registrarMovimentos: o custo lido aqui é estável.
  const ids = input.itens.map((i) => i.produtoId);
  const atuais = await tx<{ id: string; custo: number | null }[]>`SELECT id, custo FROM produto WHERE id IN ${tx(ids)}`;
  const custoAtual = new Map(atuais.map((p) => [p.id, p.custo]));

  const mudancas = input.itens.filter((i) => i.custoUnitario !== null && i.custoUnitario !== custoAtual.get(i.produtoId));
  if (mudancas.length > 0 && usuario.papel !== "DONO") {
    throw new ErroProibido("Só o dono pode alterar o custo do produto: deixe o custo em branco ou peça ao dono");
  }
  if (mudancas.some((i) => i.custoUnitario === 0)) throw new ErroRegraNegocio("Custo zero não é aceito: deixe em branco se não souber");

  const [criada] = await tx<{ id: string }[]>`
    INSERT INTO compra (fornecedor_id, usuario_id, motivo, texto_original)
    VALUES (${input.fornecedorId}, ${usuario.id}, ${input.motivo}, ${input.textoOriginal})
    RETURNING id
  `;
  if (!criada) throw new Error("INSERT de compra não retornou linha");
  const compraId = criada.id;

  for (const i of input.itens) {
    await tx`
      INSERT INTO compra_item (compra_id, produto_id, quantidade, custo_unitario, custo_anterior)
      VALUES (${compraId}, ${i.produtoId}, ${i.quantidade}, ${i.custoUnitario}, ${custoAtual.get(i.produtoId) ?? null})
    `;
  }

  for (const i of mudancas) {
    await tx`UPDATE produto SET custo = ${i.custoUnitario}, atualizado_em = now() WHERE id = ${i.produtoId}`;
    await registrarAuditoria(tx, {
      usuarioId: usuario.id,
      entidade: "produto",
      entidadeId: i.produtoId,
      acao: "ALTERAR_CUSTO",
      antes: { custo: custoAtual.get(i.produtoId) ?? null },
      depois: { custo: i.custoUnitario },
      motivo: input.motivo,
    });
  }

  return obterCompra(compraId, tx);
}
