import type {
  Cliente, ClienteDetalhe, ClienteFiltro, ClienteInativo, ClienteInput, ClientePatch, ClienteResumo, ProdutoComprado,
} from "@borracharia/shared";
import { registrarAuditoria } from "../lib/audit.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroNaoEncontrado, mapearViolacaoUnica } from "../lib/erros.js";
import { diasSemComprar, ticketMedio } from "./cliente.calculo.js";
import { listarVendas } from "./vendas.service.js";

interface LinhaCliente {
  id: string;
  nome: string;
  telefone: string | null;
  observacao: string | null;
  ativo: boolean;
  criadoEm: Date;
}

interface LinhaResumo extends LinhaCliente {
  totalGasto: number;
  qtdCompras: number;
  ultimaCompraEm: Date | null;
}

const MENSAGENS_UNICAS = {
  uq_cliente_nome: "Já existe um cliente com esse nome (diferencie com o sobrenome)",
};

const paraCliente = (l: LinhaCliente): Cliente => ({
  id: l.id, nome: l.nome, telefone: l.telefone, observacao: l.observacao, ativo: l.ativo, criadoEm: l.criadoEm.toISOString(),
});

const paraResumo = (l: LinhaResumo): ClienteResumo => ({
  ...paraCliente(l),
  totalGasto: Number(l.totalGasto),
  qtdCompras: l.qtdCompras,
  ultimaCompraEm: l.ultimaCompraEm ? l.ultimaCompraEm.toISOString() : null,
});

/** Compras CONCLUÍDAS por cliente: canceladas nunca entram nas métricas. */
const SELECT_RESUMO = (tx: Tx | typeof sql) => tx`
  SELECT c.id, c.nome, c.telefone, c.observacao, c.ativo, c.criado_em,
         COALESCE(m.total_gasto, 0) AS total_gasto,
         COALESCE(m.qtd_compras, 0)::int AS qtd_compras,
         m.ultima_compra_em
  FROM cliente c
  LEFT JOIN (
    SELECT v.cliente_id,
           SUM(i.preco_cobrado * i.quantidade) AS total_gasto,
           COUNT(DISTINCT v.id) AS qtd_compras,
           MAX(v.criado_em) AS ultima_compra_em
    FROM venda v JOIN venda_item i ON i.venda_id = v.id
    WHERE v.status = 'CONCLUIDA' AND v.cliente_id IS NOT NULL
    GROUP BY v.cliente_id
  ) m ON m.cliente_id = c.id
`;

export async function listarClientes(f: ClienteFiltro): Promise<ClienteResumo[]> {
  const busca = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const linhas = await sql<LinhaResumo[]>`
    ${SELECT_RESUMO(sql)}
    WHERE (${f.incluirInativos === true} OR c.ativo)
      AND (${busca}::text IS NULL OR c.nome ILIKE ${busca} OR c.telefone ILIKE ${busca})
    ORDER BY c.nome
    LIMIT 200
  `;
  return linhas.map(paraResumo);
}

/** Clientes ativos que já compraram e estão há mais de `dias` sem comprar, do que mais gastou ao que menos gastou. */
export async function listarInativos(dias: number): Promise<ClienteInativo[]> {
  const agora = new Date();
  const linhas = await sql<LinhaResumo[]>`
    ${SELECT_RESUMO(sql)}
    WHERE c.ativo AND m.ultima_compra_em IS NOT NULL
      AND m.ultima_compra_em < now() - make_interval(days => ${dias})
    ORDER BY total_gasto DESC, m.ultima_compra_em ASC
    LIMIT 200
  `;
  return linhas.map((l) => ({ ...paraResumo(l), diasSemComprar: diasSemComprar(l.ultimaCompraEm, agora) ?? 0 }));
}

export async function obterClienteResumo(id: string, tx: Tx | typeof sql = sql): Promise<ClienteResumo> {
  const [l] = await tx<LinhaResumo[]>`${SELECT_RESUMO(tx)} WHERE c.id = ${id}`;
  if (!l) throw new ErroNaoEncontrado("Cliente");
  return paraResumo(l);
}

export async function obterClienteDetalhe(id: string): Promise<ClienteDetalhe> {
  const resumo = await obterClienteResumo(id);
  const [produtos, compras] = await Promise.all([
    sql<(Omit<ProdutoComprado, "total"> & { total: number })[]>`
      SELECT p.id AS produto_id, p.nome AS produto_nome, SUM(i.quantidade * COALESCE(vendido.fator_juncao, 1))::int AS quantidade,
             SUM(i.preco_cobrado * i.quantidade) AS total
      FROM venda v
      JOIN venda_item i ON i.venda_id = v.id
      JOIN produto vendido ON vendido.id = i.produto_id
      JOIN produto p ON p.id = COALESCE(vendido.juntado_em, vendido.id)
      WHERE v.cliente_id = ${id} AND v.status = 'CONCLUIDA'
      GROUP BY p.id, p.nome
      ORDER BY quantidade DESC, total DESC
      LIMIT 5
    `,
    listarVendas({ clienteId: id }),
  ]);
  return {
    ...resumo,
    ticketMedio: ticketMedio(resumo.totalGasto, resumo.qtdCompras),
    diasSemComprar: diasSemComprar(resumo.ultimaCompraEm ? new Date(resumo.ultimaCompraEm) : null, new Date()),
    produtosMaisComprados: produtos.map((p) => ({ ...p, total: Number(p.total) })),
    compras: compras.slice(0, 50),
  };
}

export async function criarCliente(input: ClienteInput, usuarioId: string): Promise<Cliente> {
  try {
    return await sql.begin(async (tx) => {
      const [l] = await tx<LinhaCliente[]>`
        INSERT INTO cliente (nome, telefone, observacao)
        VALUES (${input.nome.trim()}, ${input.telefone}, ${input.observacao})
        RETURNING id, nome, telefone, observacao, ativo, criado_em
      `;
      if (!l) throw new Error("INSERT de cliente não retornou linha");
      const criado = paraCliente(l);
      await registrarAuditoria(tx, {
        usuarioId, entidade: "cliente", entidadeId: criado.id, acao: "CRIAR", depois: criado, motivo: "Cadastro de cliente",
      });
      return criado;
    });
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

/** Alteração com motivo obrigatório: antes/depois vão para a auditoria, na mesma transação. */
export async function atualizarCliente(id: string, patch: ClientePatch, usuarioId: string): Promise<Cliente> {
  const { motivo, ...campos } = patch;
  try {
    return await sql.begin(async (tx) => {
      const [antesLinha] = await tx<LinhaCliente[]>`
        SELECT id, nome, telefone, observacao, ativo, criado_em FROM cliente WHERE id = ${id} FOR UPDATE
      `;
      if (!antesLinha) throw new ErroNaoEncontrado("Cliente");
      const antes = paraCliente(antesLinha);
      const novo = { ...antes, ...campos };
      const [depoisLinha] = await tx<LinhaCliente[]>`
        UPDATE cliente SET nome = ${novo.nome.trim()}, telefone = ${novo.telefone}, observacao = ${novo.observacao}
        WHERE id = ${id}
        RETURNING id, nome, telefone, observacao, ativo, criado_em
      `;
      if (!depoisLinha) throw new Error("UPDATE de cliente não retornou linha");
      const depois = paraCliente(depoisLinha);
      await registrarAuditoria(tx, { usuarioId, entidade: "cliente", entidadeId: id, acao: "ALTERAR", antes, depois, motivo });
      return depois;
    });
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

export async function desativarCliente(id: string, motivo: string, usuarioId: string): Promise<void> {
  await sql.begin(async (tx) => {
    const [r] = await tx`UPDATE cliente SET ativo = false WHERE id = ${id} AND ativo RETURNING id`;
    if (!r) throw new ErroNaoEncontrado("Cliente");
    await registrarAuditoria(tx, { usuarioId, entidade: "cliente", entidadeId: id, acao: "DESATIVAR", motivo });
  });
}
