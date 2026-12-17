-- Up Migration
CREATE TABLE cliente (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL CHECK (length(btrim(nome)) >= 2),
  telefone    text CHECK (telefone IS NULL OR length(btrim(telefone)) >= 8),
  observacao  text,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
-- Nome único sem diferenciar caixa/espaços (mesma regra do produto): evita duplicatas como na planilha.
CREATE UNIQUE INDEX uq_cliente_nome ON cliente (lower(btrim(nome)));

-- cliente_nome continua existindo (vendas antigas e fallback); cliente_id é o vínculo novo.
ALTER TABLE venda ADD COLUMN cliente_id uuid REFERENCES cliente(id);
CREATE INDEX idx_venda_cliente ON venda (cliente_id, criado_em DESC) WHERE cliente_id IS NOT NULL;

-- Down Migration
DROP INDEX idx_venda_cliente;
ALTER TABLE venda DROP COLUMN cliente_id;
DROP TABLE cliente;
