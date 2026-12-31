import { formatarMedida } from "@borracharia/shared";
import type { CaracteristicasProduto, ComprarResposta, DescontosResposta, GiroResposta, MargemResposta, Periodo, PeriodoQuery, ResumoResposta, SugestaoCompra } from "@borracharia/shared";
import { env } from "../config/env.js";
import { sql } from "../lib/db.js";
import { JANELAS_DEMANDA, JANELA_MAXIMA_DIAS } from "../analises/config.js";
import { calcularVendaDiaria } from "../analises/demanda.js";
import { calcularGiro } from "../analises/giro.js";
import { agregarMargem, calcularMargem, type LinhaVenda } from "../analises/margem.js";
import { arredondar } from "../analises/numeros.js";
import { dataNoFuso, diasNoPeriodo, resolverPeriodo } from "../analises/periodo.js";
import { ordenarSugestoes, sugerirCompra } from "../analises/sugestao.js";
import { COLUNA_NAO_SE_APLICA } from "./produto.service.js";

const MS_DIA = 86_400_000;

/** Colunas do produto que toda análise devolve; a medida é derivada delas, como em `GET /produtos`. */
type LinhaCaracteristicas = Omit<CaracteristicasProduto, "medida">;
const COLUNAS_CARACTERISTICAS = sql`p.categoria, p.categoria_id, p.atributos, ${COLUNA_NAO_SE_APLICA}`;

const caracteristicas = ({ categoria, categoriaId, atributos, atributosNa }: LinhaCaracteristicas): CaracteristicasProduto => ({
  categoria, categoriaId, atributos, atributosNa, medida: formatarMedida(atributos),
});

/** Filtro de período em datas locais (fuso do negócio), sobre `venda_linha.criado_em`. */
const noPeriodo = (p: Periodo) => sql`
  (l.criado_em AT TIME ZONE ${env.APP_FUSO_HORARIO})::date BETWEEN ${p.de}::date AND ${p.ate}::date
`;

const periodoDe = (q: PeriodoQuery): Periodo => resolverPeriodo(q, dataNoFuso(new Date(), env.APP_FUSO_HORARIO));

/** Dias desde a primeira venda registrada (0 se nunca vendeu): limita a confiança da demanda. */
async function diasDeHistorico(agora: Date): Promise<number> {
  const [r] = await sql<{ primeira: Date | null }[]>`SELECT MIN(criado_em) AS primeira FROM venda_linha`;
  if (!r?.primeira) return 0;
  return Math.max(1, Math.ceil((agora.getTime() - r.primeira.getTime()) / MS_DIA));
}

export async function sugestoesDeCompra(): Promise<ComprarResposta> {
  const [{ dias: janela30 }, { dias: janela60 }, { dias: janela90 }] = JANELAS_DEMANDA;
  const agora = new Date();
  const diasHistorico = await diasDeHistorico(agora);

  const linhas = await sql<
    Array<LinhaCaracteristicas & {
      id: string; nome: string; saldo: number; estoqueMinimo: number;
      custo: number | null; precoTabela: number | null; fornecedorId: string | null; fornecedorNome: string | null;
      prazoReposicaoDias: number | null; u30: number; u60: number; u90: number;
    }>
  >`
    WITH v AS (
      SELECT l.produto_id,
             COALESCE(SUM(l.quantidade) FILTER (WHERE l.criado_em >= now() - make_interval(days => ${janela30})), 0)::int AS u30,
             COALESCE(SUM(l.quantidade) FILTER (WHERE l.criado_em >= now() - make_interval(days => ${janela60})), 0)::int AS u60,
             COALESCE(SUM(l.quantidade) FILTER (WHERE l.criado_em >= now() - make_interval(days => ${janela90})), 0)::int AS u90
      FROM venda_linha l
      WHERE l.criado_em >= now() - make_interval(days => ${JANELA_MAXIMA_DIAS})
      GROUP BY l.produto_id
    )
    SELECT p.id, p.nome, ${COLUNAS_CARACTERISTICAS}, s.saldo, p.estoque_minimo, p.custo, p.preco_tabela,
           f.id AS fornecedor_id, f.nome AS fornecedor_nome, f.prazo_reposicao_dias,
           COALESCE(v.u30, 0) AS u30, COALESCE(v.u60, 0) AS u60, COALESCE(v.u90, 0) AS u90
    FROM produto p
    JOIN saldo_estoque s ON s.produto_id = p.id
    LEFT JOIN fornecedor f ON f.id = p.fornecedor_id AND f.ativo
    LEFT JOIN v ON v.produto_id = p.id
    WHERE p.ativo
  `;

  const sugestoes: SugestaoCompra[] = [];
  for (const l of linhas) {
    const vendaDia = calcularVendaDiaria({ [janela30]: l.u30, [janela60]: l.u60, [janela90]: l.u90 }, diasHistorico);
    const prazoDoFornecedor = l.prazoReposicaoDias !== null;
    const prazoDias = l.prazoReposicaoDias ?? env.ANALISE_PRAZO_PADRAO_DIAS;
    const r = sugerirCompra({
      saldo: l.saldo, estoqueMinimo: l.estoqueMinimo, vendaDia, prazoDias, folgaDias: env.ANALISE_FOLGA_DIAS, prazoDoFornecedor,
    });
    if (r.urgencia === "OK") continue;
    const margemUnit = l.custo !== null && l.precoTabela !== null ? l.precoTabela - l.custo : null;
    sugestoes.push({
      produtoId: l.id, nome: l.nome, ...caracteristicas(l), saldo: l.saldo, estoqueMinimo: l.estoqueMinimo,
      vendaDia, diasEstoque: r.diasEstoque, urgencia: r.urgencia, quantidadeSugerida: r.quantidadeSugerida,
      fornecedorId: l.fornecedorId, fornecedorNome: l.fornecedorNome, prazoDias, custo: l.custo, precoTabela: l.precoTabela,
      lucroPotencial: margemUnit === null ? null : arredondar(margemUnit * r.quantidadeSugerida, 2),
      motivo: r.motivo,
    });
  }

  const itens = ordenarSugestoes(sugestoes);
  return {
    geradoEm: agora.toISOString(),
    folgaDias: env.ANALISE_FOLGA_DIAS,
    diasHistorico,
    totais: { criticos: itens.filter((i) => i.urgencia === "CRITICO").length, atencao: itens.filter((i) => i.urgencia === "ATENCAO").length },
    itens,
  };
}

interface LinhaAgregada extends LinhaVenda, LinhaCaracteristicas {
  produtoId: string;
  nome: string;
}

export async function margem(q: PeriodoQuery): Promise<MargemResposta> {
  const periodo = periodoDe(q);
  const linhas = await sql<LinhaAgregada[]>`
    SELECT l.produto_id, p.nome, ${COLUNAS_CARACTERISTICAS}, l.quantidade, l.preco_cobrado, l.custo
    FROM venda_linha l JOIN produto p ON p.id = l.produto_id
    WHERE ${noPeriodo(periodo)}
  `;

  const porProduto = new Map<string, LinhaAgregada[]>();
  const porCategoria = new Map<string, LinhaAgregada[]>();
  for (const l of linhas) {
    porProduto.set(l.produtoId, [...(porProduto.get(l.produtoId) ?? []), l]);
    porCategoria.set(l.categoria, [...(porCategoria.get(l.categoria) ?? []), l]);
  }

  return {
    periodo,
    geral: agregarMargem(linhas),
    porCategoria: [...porCategoria.entries()]
      .map(([categoria, ls]) => ({ categoria, ...agregarMargem(ls) }))
      .sort((a, b) => b.lucro - a.lucro),
    porProduto: [...porProduto.values()]
      .map((ls) => {
        const [primeira] = ls;
        if (!primeira) throw new Error("grupo de produto vazio");
        return {
          produtoId: primeira.produtoId, nome: primeira.nome, ...caracteristicas(primeira),
          semCusto: ls.some((l) => l.custo === null && l.precoCobrado !== null), ...agregarMargem(ls),
        };
      })
      .sort((a, b) => b.lucro - a.lucro || b.receita - a.receita),
  };
}

export async function giro(q: PeriodoQuery): Promise<GiroResposta> {
  const periodo = periodoDe(q);
  const dias = diasNoPeriodo(periodo);
  const linhas = await sql<Array<LinhaCaracteristicas & { id: string; nome: string; saldo: number; custo: number | null; unidades: number }>>`
    SELECT p.id, p.nome, ${COLUNAS_CARACTERISTICAS}, s.saldo, p.custo,
           COALESCE(SUM(l.quantidade) FILTER (WHERE ${noPeriodo(periodo)}), 0)::int AS unidades
    FROM produto p
    JOIN saldo_estoque s ON s.produto_id = p.id
    LEFT JOIN venda_linha l ON l.produto_id = p.id
    WHERE p.ativo
    GROUP BY p.id, s.saldo
    HAVING s.saldo > 0 OR COALESCE(SUM(l.quantidade) FILTER (WHERE ${noPeriodo(periodo)}), 0) > 0
  `;
  const itens = linhas
    .map((l) => ({
      produtoId: l.id, nome: l.nome, ...caracteristicas(l), saldo: l.saldo, unidadesVendidas: l.unidades,
      ...calcularGiro({ unidadesVendidas: l.unidades, saldo: l.saldo, diasPeriodo: dias, custo: l.custo }),
    }))
    // Parados com mais dinheiro encalhado primeiro; depois os que mais giram.
    .sort((a, b) => Number(b.parado) - Number(a.parado) || (b.capitalParado ?? 0) - (a.capitalParado ?? 0) || (b.giro ?? 0) - (a.giro ?? 0));
  return { periodo, totalCapitalParado: arredondar(itens.reduce((s, i) => s + (i.capitalParado ?? 0), 0), 2), itens };
}

export async function resumo(q: PeriodoQuery): Promise<ResumoResposta> {
  const periodo = periodoDe(q);
  const [t] = await sql<Array<{ faturamento: number; lucro: number; receitaComCusto: number; faturamentoVendas: number; vendas: number; itens: number; desconto: number; acrescimo: number }>>`
    SELECT COALESCE(SUM(l.preco_cobrado * l.quantidade), 0) AS faturamento,
           COALESCE(SUM((l.preco_cobrado - l.custo) * l.quantidade) FILTER (WHERE l.custo IS NOT NULL AND l.preco_cobrado IS NOT NULL), 0) AS lucro,
           COALESCE(SUM(l.preco_cobrado * l.quantidade) FILTER (WHERE l.custo IS NOT NULL), 0) AS receita_com_custo,
           COALESCE(SUM(l.preco_cobrado * l.quantidade) FILTER (WHERE l.venda_id IS NOT NULL), 0) AS faturamento_vendas,
           COUNT(DISTINCT l.venda_id)::int AS vendas,
           COALESCE(SUM(l.quantidade), 0)::int AS itens,
           COALESCE(SUM((l.preco_tabela - l.preco_cobrado) * l.quantidade) FILTER (WHERE l.preco_tabela > l.preco_cobrado), 0) AS desconto,
           COALESCE(SUM((l.preco_cobrado - l.preco_tabela) * l.quantidade) FILTER (WHERE l.preco_tabela < l.preco_cobrado), 0) AS acrescimo
    FROM venda_linha l WHERE ${noPeriodo(periodo)}
  `;
  const [c] = await sql<{ canceladas: number }[]>`
    SELECT COUNT(*)::int AS canceladas FROM venda l
    WHERE l.status = 'CANCELADA' AND ${noPeriodo(periodo)}
  `;
  const motivos = await sql<Array<{ motivo: string; vezes: number; valor: number }>>`
    SELECT MIN(btrim(l.motivo_preco)) AS motivo, COUNT(*)::int AS vezes,
           SUM((l.preco_tabela - l.preco_cobrado) * l.quantidade) AS valor
    FROM venda_linha l
    WHERE ${noPeriodo(periodo)} AND l.preco_tabela > l.preco_cobrado AND l.motivo_preco IS NOT NULL
    GROUP BY lower(btrim(l.motivo_preco))
    ORDER BY vezes DESC, valor DESC
    LIMIT 5
  `;
  if (!t) throw new Error("agregado do resumo não retornou linha");
  return {
    periodo,
    faturamento: arredondar(t.faturamento, 2),
    lucro: arredondar(t.lucro, 2),
    margem: calcularMargem(t.receitaComCusto, t.lucro),
    vendas: t.vendas,
    vendasCanceladas: c?.canceladas ?? 0,
    itensVendidos: t.itens,
    // Ticket médio só com vendas registradas no sistema (o histórico da planilha não tem "documento" de venda).
    ticketMedio: t.vendas > 0 ? arredondar(t.faturamentoVendas / t.vendas, 2) : null,
    descontoTotal: arredondar(t.desconto, 2),
    acrescimoTotal: arredondar(t.acrescimo, 2),
    topMotivosDesconto: motivos.map((m) => ({ ...m, valor: arredondar(m.valor, 2) })),
  };
}

/** Todas as linhas de venda com desconto (e o motivo) do período; o resumo só traz o top 5 de motivos. */
export async function descontos(q: PeriodoQuery): Promise<DescontosResposta> {
  const periodo = periodoDe(q);
  const linhas = await sql<Array<LinhaCaracteristicas & { vendaId: string; data: string; produtoId: string; produto: string; motivo: string; quantidade: number; precoTabela: number; precoCobrado: number; desconto: number }>>`
    SELECT l.venda_id, to_char((l.criado_em AT TIME ZONE ${env.APP_FUSO_HORARIO})::date, 'YYYY-MM-DD') AS data,
           l.produto_id, p.nome AS produto, ${COLUNAS_CARACTERISTICAS}, btrim(l.motivo_preco) AS motivo, l.quantidade,
           l.preco_tabela, l.preco_cobrado, (l.preco_tabela - l.preco_cobrado) * l.quantidade AS desconto
    FROM venda_linha l JOIN produto p ON p.id = l.produto_id
    WHERE ${noPeriodo(periodo)} AND l.venda_id IS NOT NULL AND l.preco_tabela > l.preco_cobrado AND l.motivo_preco IS NOT NULL
    ORDER BY l.criado_em DESC
  `;
  const itens = linhas.map((l) => ({ ...l, ...caracteristicas(l), desconto: arredondar(l.desconto, 2) }));
  return { periodo, totalDesconto: arredondar(itens.reduce((s, i) => s + i.desconto, 0), 2), itens };
}
