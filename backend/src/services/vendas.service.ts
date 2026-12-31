import type { CancelarVenda, StatusVenda, Venda, VendaFiltro, VendaInput, VendaResumo } from "@borracharia/shared";
import { env } from "../config/env.js";
import { registrarAuditoria } from "../lib/audit.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroConflito, ErroNaoEncontrado, ErroRegraNegocio, ErroValidacao } from "../lib/erros.js";
import { registrarMovimentos } from "./estoque.service.js";
import { travarFamilia } from "./juncao.service.js";
import { calcularTotais, exigeMotivoPreco } from "./vendas.calculo.js";

interface LinhaVenda {
  id: string;
  numero: number;
  status: StatusVenda;
  clienteId: string | null;
  clienteNome: string | null;
  usuarioNome: string | null;
  criadoEm: Date;
  canceladaEm: Date | null;
  motivoCancelamento: string | null;
}

interface LinhaItem {
  produtoId: string;
  produtoNome: string;
  quantidade: number;
  precoTabela: number | null;
  precoCobrado: number;
  custo: number | null;
  motivoPreco: string | null;
}

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

function paraVenda(v: LinhaVenda, itens: LinhaItem[]): Venda {
  return {
    id: v.id,
    numero: v.numero,
    status: v.status,
    clienteId: v.clienteId,
    clienteNome: v.clienteNome,
    usuarioNome: v.usuarioNome,
    criadoEm: v.criadoEm.toISOString(),
    canceladaEm: iso(v.canceladaEm),
    motivoCancelamento: v.motivoCancelamento,
    ...calcularTotais(itens),
    itens,
  };
}

const SELECT_VENDA = (tx: Tx | typeof sql) => tx`
  SELECT v.id, v.numero, v.status, v.cliente_id, COALESCE(c.nome, v.cliente_nome) AS cliente_nome,
         u.nome AS usuario_nome, v.criado_em, v.cancelada_em, v.motivo_cancelamento
  FROM venda v
  LEFT JOIN usuario u ON u.id = v.usuario_id
  LEFT JOIN cliente c ON c.id = v.cliente_id
`;

export async function obterVenda(id: string, tx: Tx | typeof sql = sql): Promise<Venda> {
  const [v] = await tx<LinhaVenda[]>`${SELECT_VENDA(tx)} WHERE v.id = ${id}`;
  if (!v) throw new ErroNaoEncontrado("Venda");
  const itens = await tx<LinhaItem[]>`
    SELECT i.produto_id, p.nome AS produto_nome, i.quantidade, i.preco_tabela, i.preco_cobrado, i.custo, i.motivo_preco
    FROM venda_item i JOIN produto p ON p.id = i.produto_id
    WHERE i.venda_id = ${id} ORDER BY i.id
  `;
  return paraVenda(v, itens);
}

/**
 * Cria a venda em UMA transação: trava os produtos, congela preço de tabela e custo, confere o
 * motivo de qualquer preço diferente da tabela e baixa o estoque pelo mesmo caminho do livro-razão.
 */
export async function criarVenda(input: VendaInput, usuarioId: string): Promise<Venda> {
  const ids = [...new Set(input.itens.map((i) => i.produtoId))].sort();

  return sql.begin(async (tx) => {
    const produtos = await tx<{ id: string; nome: string; ativo: boolean; custo: number | null; precoTabela: number | null }[]>`
      SELECT id, nome, ativo, custo, preco_tabela FROM produto WHERE id IN ${tx(ids)} ORDER BY id FOR UPDATE
    `;
    const porId = new Map(produtos.map((p) => [p.id, p]));

    const itensCongelados = input.itens.map((i) => {
      const p = porId.get(i.produtoId);
      if (!p) throw new ErroNaoEncontrado("Produto");
      if (!p.ativo) throw new ErroRegraNegocio(`"${p.nome}" está inativo`);
      const precisaMotivo = exigeMotivoPreco(p.precoTabela, i.precoUnitario);
      if (precisaMotivo && !i.motivoPreco) {
        throw new ErroValidacao(
          p.precoTabela === null
            ? `"${p.nome}" não tem preço de tabela: informe o motivo do preço cobrado`
            : `Preço de "${p.nome}" difere da tabela (${p.precoTabela}): informe o motivo`,
        );
      }
      return { ...i, precoTabela: p.precoTabela, custo: p.custo, motivoPreco: precisaMotivo ? i.motivoPreco : null };
    });

    // Cliente vinculado: precisa existir e estar ativo. O nome exibido vem do cadastro (cliente_nome guarda
    // só o snapshot do momento da venda, para o legado).
    let clienteNome = input.clienteNome;
    if (input.clienteId) {
      const [c] = await tx<{ nome: string; ativo: boolean }[]>`SELECT nome, ativo FROM cliente WHERE id = ${input.clienteId} FOR SHARE`;
      if (!c) throw new ErroNaoEncontrado("Cliente");
      if (!c.ativo) throw new ErroRegraNegocio(`O cliente "${c.nome}" está inativo`);
      clienteNome = c.nome;
    }

    const [nova] = await tx<{ id: string; numero: number }[]>`
      INSERT INTO venda (cliente_id, cliente_nome, usuario_id) VALUES (${input.clienteId}, ${clienteNome}, ${usuarioId})
      RETURNING id, numero
    `;
    if (!nova) throw new Error("INSERT de venda não retornou linha");

    for (const i of itensCongelados) {
      await tx`
        INSERT INTO venda_item (venda_id, produto_id, quantidade, preco_tabela, preco_cobrado, custo, motivo_preco)
        VALUES (${nova.id}, ${i.produtoId}, ${i.quantidade}, ${i.precoTabela}, ${i.precoUnitario}, ${i.custo}, ${i.motivoPreco})
      `;
    }

    await registrarMovimentos(
      tx,
      itensCongelados.map((i) => ({ produtoId: i.produtoId, tipo: "VENDA" as const, quantidade: -i.quantidade, precoUnitario: i.precoUnitario })),
      { motivo: `Venda #${nova.numero}`, usuarioId, origem: "venda" },
    );
    await registrarAuditoria(tx, {
      usuarioId, entidade: "venda", entidadeId: nova.id, acao: "CRIAR", motivo: `Venda #${nova.numero}`,
    });
    return obterVenda(nova.id, tx);
  }) as Promise<Venda>;
}

export async function listarVendas(f: VendaFiltro): Promise<VendaResumo[]> {
  const linhas = await sql<(LinhaVenda & { qtdItens: number; total: number; lucro: number; itensSemCusto: number })[]>`
    SELECT v.id, v.numero, v.status, v.cliente_id, COALESCE(c.nome, v.cliente_nome) AS cliente_nome,
           u.nome AS usuario_nome, v.criado_em, v.cancelada_em, v.motivo_cancelamento,
           COUNT(i.id)::int AS qtd_itens,
           COALESCE(SUM(i.preco_cobrado * i.quantidade), 0) AS total,
           COALESCE(SUM((i.preco_cobrado - i.custo) * i.quantidade) FILTER (WHERE i.custo IS NOT NULL), 0) AS lucro,
           (COUNT(i.id) FILTER (WHERE i.custo IS NULL))::int AS itens_sem_custo
    FROM venda v
    LEFT JOIN usuario u ON u.id = v.usuario_id
    LEFT JOIN cliente c ON c.id = v.cliente_id
    LEFT JOIN venda_item i ON i.venda_id = v.id
    WHERE (${f.status ?? null}::text IS NULL OR v.status = ${f.status ?? null})
      AND (${f.clienteId ?? null}::uuid IS NULL OR v.cliente_id = ${f.clienteId ?? null})
      AND (${f.de ?? null}::date IS NULL OR (v.criado_em AT TIME ZONE ${env.APP_FUSO_HORARIO})::date >= ${f.de ?? null}::date)
      AND (${f.ate ?? null}::date IS NULL OR (v.criado_em AT TIME ZONE ${env.APP_FUSO_HORARIO})::date <= ${f.ate ?? null}::date)
    GROUP BY v.id, u.nome, c.nome
    ORDER BY v.criado_em DESC, v.numero DESC
    LIMIT 500
  `;
  return linhas.map((l) => ({
    id: l.id,
    numero: l.numero,
    status: l.status,
    clienteId: l.clienteId,
    clienteNome: l.clienteNome,
    usuarioNome: l.usuarioNome,
    criadoEm: l.criadoEm.toISOString(),
    canceladaEm: iso(l.canceladaEm),
    motivoCancelamento: l.motivoCancelamento,
    total: Number(l.total),
    lucro: Number(l.lucro),
    itensSemCusto: l.itensSemCusto,
    qtdItens: l.qtdItens,
  }));
}

/** Cancela devolvendo o estoque com AJUSTE (o livro-razão nunca é apagado) e audita o motivo. */
export async function cancelarVenda(id: string, { motivo }: CancelarVenda, usuarioId: string): Promise<Venda> {
  return sql.begin(async (tx) => {
    const [v] = await tx<{ numero: number; status: StatusVenda }[]>`
      SELECT numero, status FROM venda WHERE id = ${id} FOR UPDATE
    `;
    if (!v) throw new ErroNaoEncontrado("Venda");
    if (v.status === "CANCELADA") throw new ErroConflito(`A venda #${v.numero} já está cancelada`);

    const itens = await tx<{ produtoId: string; quantidade: number }[]>`
      SELECT produto_id, quantidade FROM venda_item WHERE venda_id = ${id}
    `;
    await tx`
      UPDATE venda SET status = 'CANCELADA', cancelada_em = now(), cancelada_por = ${usuarioId},
                       motivo_cancelamento = ${motivo}
      WHERE id = ${id}
    `;
    // Produto juntado a outro depois da venda: a devolução vai para o que ficou, com o fator.
    const produtos = await travarFamilia(tx, itens.map((i) => i.produtoId));
    const devolucao = itens.map((i) => {
      const p = produtos.get(i.produtoId);
      return { produtoId: p?.juntadoEm ?? i.produtoId, quantidade: i.quantidade * (p?.fatorJuncao ?? 1) };
    });
    await registrarMovimentos(
      tx,
      devolucao.map((d) => ({ ...d, tipo: "AJUSTE" as const, precoUnitario: null })),
      { motivo: `Cancelamento da venda #${v.numero}: ${motivo}`, usuarioId, origem: "venda", permitirInativo: true },
    );
    await registrarAuditoria(tx, {
      usuarioId, entidade: "venda", entidadeId: id, acao: "CANCELAR",
      antes: { status: "CONCLUIDA" }, depois: { status: "CANCELADA" }, motivo,
    });
    return obterVenda(id, tx);
  }) as Promise<Venda>;
}
