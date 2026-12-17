-- Up Migration
-- Histórico das entradas confirmadas por lista de compras. O estoque em si continua sendo
-- derivado de movimento_estoque (cada item gera um movimento COMPRA na mesma transação).
CREATE TABLE compra (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero         integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  fornecedor_id  uuid REFERENCES fornecedor(id),
  usuario_id     uuid REFERENCES usuario(id),
  motivo         text NOT NULL CHECK (length(btrim(motivo)) >= 3),
  texto_original text,
  criado_em      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_compra_criado_em ON compra (criado_em DESC);

CREATE TABLE compra_item (
  id              bigserial PRIMARY KEY,
  compra_id       uuid NOT NULL REFERENCES compra(id),
  produto_id      uuid NOT NULL REFERENCES produto(id),
  quantidade      integer NOT NULL CHECK (quantidade > 0),
  custo_unitario  numeric(12,2) CHECK (custo_unitario IS NULL OR custo_unitario >= 0),
  custo_anterior  numeric(12,2) CHECK (custo_anterior IS NULL OR custo_anterior >= 0),
  UNIQUE (compra_id, produto_id)
);
CREATE INDEX idx_compra_item_produto ON compra_item (produto_id);

CREATE FUNCTION bloquear_alteracao_compra() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% é imutável: registre um AJUSTE com motivo', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_compra_imutavel BEFORE UPDATE OR DELETE ON compra
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_compra();
CREATE TRIGGER trg_compra_item_imutavel BEFORE UPDATE OR DELETE ON compra_item
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_compra();

-- Down Migration
DROP TABLE compra_item;
DROP TABLE compra;
DROP FUNCTION bloquear_alteracao_compra();
