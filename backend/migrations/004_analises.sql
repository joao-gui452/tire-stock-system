-- Up Migration
-- Fonte única das linhas de venda para as análises:
--  * vendas novas (venda_item de vendas CONCLUÍDAS): preço, custo e preço de tabela CONGELADOS;
--  * histórico da planilha/lançamentos avulsos (movimento VENDA que não veio de /vendas): sem preço de
--    tabela histórico (NULL, fora da análise de desconto) e com o custo ATUAL do produto (estimativa).
-- Vendas canceladas saem inteiras (a venda deixa de ser CONCLUIDA), sem distorcer a data da demanda.
CREATE VIEW venda_linha AS
  SELECT vi.produto_id,
         v.criado_em,
         vi.quantidade,
         vi.preco_cobrado,
         vi.preco_tabela,
         vi.custo,
         vi.motivo_preco,
         v.id AS venda_id,
         'venda'::text AS origem
  FROM venda_item vi
  JOIN venda v ON v.id = vi.venda_id
  WHERE v.status = 'CONCLUIDA'
  UNION ALL
  SELECT m.produto_id,
         m.criado_em,
         -m.quantidade,
         m.preco_unitario,
         NULL::numeric(12,2),
         p.custo,
         NULL::text,
         NULL::uuid,
         m.origem
  FROM movimento_estoque m
  JOIN produto p ON p.id = m.produto_id
  WHERE m.tipo = 'VENDA' AND m.origem <> 'venda';

CREATE INDEX idx_movimento_venda_data ON movimento_estoque (criado_em) WHERE tipo = 'VENDA';

-- Down Migration
DROP INDEX idx_movimento_venda_data;
DROP VIEW venda_linha;
