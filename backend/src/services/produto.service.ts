import type { Produto, ProdutoFiltro, ProdutoInput, ProdutoPatch } from "@borracharia/shared";
import { formatarMedida } from "../categorias/extrair-atributos.js";
import { sql, type Tx } from "../lib/db.js";
import { registrarAuditoria } from "../lib/audit.js";
import { ErroNaoEncontrado, mapearViolacaoUnica } from "../lib/erros.js";
import { obterCategoria, obterCategoriaPorNome, validarAtributosOuErro } from "./categoria.service.js";

interface LinhaProduto {
  id: string;
  codigo: string | null;
  nome: string;
  categoria: string;
  categoriaId: string;
  atributos: Record<string, string | number>;
  veiculo: Produto["veiculo"];
  unidade: Produto["unidade"];
  fornecedorId: string | null;
  custo: number | null;
  precoTabela: number | null;
  estoqueMinimo: number;
  ativo: boolean;
  saldo: number;
}

export function paraProduto(l: LinhaProduto): Produto {
  const pendencias: Produto["pendencias"] = [];
  if (l.custo === null) pendencias.push("CUSTO");
  if (l.precoTabela === null) pendencias.push("PRECO");
  const margem =
    l.custo !== null && l.precoTabela !== null && l.precoTabela > 0
      ? Number(((l.precoTabela - l.custo) / l.precoTabela).toFixed(4))
      : null;
  return { ...l, medida: formatarMedida(l.atributos), margem, pendencias };
}

export const MENSAGENS_UNICAS = {
  uq_produto_nome: "Já existe um produto com esse nome",
  uq_produto_codigo: "Já existe um produto com esse código",
};

const SELECT_PRODUTO = (tx: Tx | typeof sql) => tx`
  SELECT p.id, p.codigo, p.nome, c.nome AS categoria, p.categoria_id, p.atributos, p.veiculo, p.unidade, p.fornecedor_id,
         p.custo, p.preco_tabela, p.estoque_minimo, p.ativo, s.saldo
  FROM produto p JOIN saldo_estoque s ON s.produto_id = p.id JOIN categoria c ON c.id = p.categoria_id
`;

export async function listarProdutos(f: ProdutoFiltro): Promise<Produto[]> {
  const busca = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const linhas = await sql<LinhaProduto[]>`
    ${SELECT_PRODUTO(sql)}
    WHERE (${f.incluirInativos === true} OR p.ativo)
      AND (${busca}::text IS NULL OR p.nome ILIKE ${busca} OR p.codigo ILIKE ${busca})
      AND (${f.categoria ?? null}::text IS NULL OR lower(btrim(c.nome)) = lower(btrim(${f.categoria ?? null})))
      AND (${f.abaixoMinimo !== true} OR s.saldo <= p.estoque_minimo)
    ORDER BY c.ordem, p.nome
  `;
  return linhas.map(paraProduto);
}

export async function obterProduto(id: string, tx: Tx | typeof sql = sql): Promise<Produto> {
  const [l] = await tx<LinhaProduto[]>`${SELECT_PRODUTO(tx)} WHERE p.id = ${id}`;
  if (!l) throw new ErroNaoEncontrado("Produto");
  return paraProduto(l);
}

/** Cadastra dentro de uma transação já aberta (a entrada por nota cria os produtos junto com a compra). */
export async function inserirProduto(tx: Tx, input: ProdutoInput, usuarioId: string, motivo: string): Promise<Produto> {
  const categoria = await obterCategoriaPorNome(input.categoria, tx);
  const atributos = validarAtributosOuErro(categoria, input.atributos, true);
  const [criadoRow] = await tx<{ id: string }[]>`
    INSERT INTO produto (codigo, nome, categoria, categoria_id, atributos, veiculo, unidade, fornecedor_id, custo, preco_tabela, estoque_minimo)
    VALUES (${input.codigo}, ${input.nome.trim()}, ${categoria.nome}, ${categoria.id}, ${tx.json(atributos)}, ${input.veiculo}, ${input.unidade},
            ${input.fornecedorId}, ${input.custo}, ${input.precoTabela}, ${input.estoqueMinimo})
    RETURNING id
  `;
  if (!criadoRow) throw new Error("INSERT de produto não retornou linha");
  const criado = await obterProduto(criadoRow.id, tx);
  await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: criado.id, acao: "CRIAR", depois: criado, motivo });
  return criado;
}

export async function criarProduto(input: ProdutoInput, usuarioId: string): Promise<Produto> {
  try {
    return await sql.begin((tx) => inserirProduto(tx, input, usuarioId, "Cadastro de produto"));
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

/** Alteração com motivo obrigatório: grava antes/depois na auditoria, na mesma transação. */
export async function atualizarProduto(id: string, patch: ProdutoPatch, usuarioId: string): Promise<Produto> {
  const { motivo, ...campos } = patch;
  try {
    return await sql.begin(async (tx) => {
      const [bloqueado] = await tx`SELECT id FROM produto WHERE id = ${id} FOR UPDATE`;
      if (!bloqueado) throw new ErroNaoEncontrado("Produto");
      const antes = await obterProduto(id, tx);
      const novo = { ...antes, ...campos };
      const mudouCategoria = campos.categoria !== undefined && campos.categoria.trim().toLowerCase() !== antes.categoria.toLowerCase();
      const categoria = mudouCategoria ? await obterCategoriaPorNome(novo.categoria, tx) : await obterCategoria(antes.categoriaId, tx);
      // Atributos só são conferidos (inclusive os obrigatórios) quando o pedido mexe neles ou na categoria:
      // assim editar o preço de um produto antigo sem aro cadastrado não trava.
      let atributos = antes.atributos;
      if (campos.atributos !== undefined || mudouCategoria) {
        const validos = validarAtributosOuErro(categoria, campos.atributos ?? antes.atributos, true);
        // Valores de atributos ocultos continuam guardados (ocultar é reversível).
        const ocultos = Object.fromEntries(Object.entries(antes.atributos).filter(([k]) => categoria.atributos.some((a) => a.chave === k && !a.ativo)));
        atributos = { ...ocultos, ...validos };
      }
      await tx`
        UPDATE produto SET codigo = ${novo.codigo}, nome = ${novo.nome.trim()}, categoria = ${categoria.nome},
          categoria_id = ${categoria.id}, atributos = ${tx.json(atributos)},
          veiculo = ${novo.veiculo}, unidade = ${novo.unidade}, fornecedor_id = ${novo.fornecedorId},
          custo = ${novo.custo}, preco_tabela = ${novo.precoTabela}, estoque_minimo = ${novo.estoqueMinimo},
          atualizado_em = now()
        WHERE id = ${id}
      `;
      const depois = await obterProduto(id, tx);
      await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: id, acao: "ALTERAR", antes, depois, motivo });
      return depois;
    });
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

export async function desativarProduto(id: string, motivo: string, usuarioId: string): Promise<void> {
  await sql.begin(async (tx) => {
    const [r] = await tx`UPDATE produto SET ativo = false, atualizado_em = now() WHERE id = ${id} AND ativo RETURNING id`;
    if (!r) throw new ErroNaoEncontrado("Produto");
    await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: id, acao: "DESATIVAR", motivo });
  });
}
