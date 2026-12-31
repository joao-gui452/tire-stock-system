-- Up Migration
-- Juntar cadastros repetidos: o que sai é desativado e aponta para o que fica. Nada é apagado nem reescrito.
-- `juntado_em` aponta SEMPRE para o destino final (juntar um produto que já recebeu outros atualiza os outros),
-- então quem lê segue um passo só. O que é preciso para desfazer fica na auditoria da junção.
ALTER TABLE produto
  ADD COLUMN juntado_em uuid REFERENCES produto(id),
  -- Quantas unidades do que fica valem uma do que saiu (caixa com 12 = 12). O teto evita estourar as contas.
  ADD COLUMN fator_juncao integer,
  ADD CONSTRAINT ck_produto_juncao CHECK (
    (juntado_em IS NULL AND fator_juncao IS NULL)
    OR (juntado_em IS NOT NULL AND juntado_em <> id AND NOT ativo AND fator_juncao IS NOT NULL AND fator_juncao BETWEEN 1 AND 1000)
  );
CREATE INDEX idx_produto_juntado_em ON produto (juntado_em) WHERE juntado_em IS NOT NULL;

-- Mesmas colunas de antes. A venda de um produto juntado conta no que ficou: quantidade vezes o fator e valores
-- divididos por ele, então quantidade x valor (faturamento, custo, lucro) não muda. No histórico importado, o
-- custo estimado continua sendo o do cadastro que saiu, para o lucro passado não mudar com a junção.
-- DROP + CREATE porque os valores deixam de ser numeric(12,2). `conceder-acesso`, que roda depois de cada
-- migration, devolve ao usuário da API a permissão de leitura.
DROP VIEW venda_linha;
CREATE VIEW venda_linha AS
  SELECT COALESCE(p.juntado_em, vi.produto_id) AS produto_id,
         v.criado_em,
         vi.quantidade * COALESCE(p.fator_juncao, 1) AS quantidade,
         vi.preco_cobrado / COALESCE(p.fator_juncao, 1) AS preco_cobrado,
         vi.preco_tabela / COALESCE(p.fator_juncao, 1) AS preco_tabela,
         vi.custo / COALESCE(p.fator_juncao, 1) AS custo,
         vi.motivo_preco,
         v.id AS venda_id,
         'venda'::text AS origem
  FROM venda_item vi
  JOIN venda v ON v.id = vi.venda_id
  JOIN produto p ON p.id = vi.produto_id
  WHERE v.status = 'CONCLUIDA'
  UNION ALL
  SELECT COALESCE(p.juntado_em, m.produto_id),
         m.criado_em,
         -m.quantidade * COALESCE(p.fator_juncao, 1),
         m.preco_unitario / COALESCE(p.fator_juncao, 1),
         NULL::numeric,
         p.custo / COALESCE(p.fator_juncao, 1),
         NULL::text,
         NULL::uuid,
         m.origem
  FROM movimento_estoque m
  JOIN produto p ON p.id = m.produto_id
  WHERE m.tipo = 'VENDA' AND m.origem <> 'venda';

-- Down Migration
DROP VIEW venda_linha;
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
DROP INDEX idx_produto_juntado_em;
ALTER TABLE produto DROP CONSTRAINT ck_produto_juncao, DROP COLUMN fator_juncao, DROP COLUMN juntado_em;
