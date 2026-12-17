-- Up Migration
CREATE TABLE venda (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero               integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  status               text NOT NULL DEFAULT 'CONCLUIDA' CHECK (status IN ('CONCLUIDA', 'CANCELADA')),
  cliente_nome         text CHECK (cliente_nome IS NULL OR length(btrim(cliente_nome)) >= 2),
  usuario_id           uuid REFERENCES usuario(id),
  criado_em            timestamptz NOT NULL DEFAULT now(),
  cancelada_em         timestamptz,
  cancelada_por        uuid REFERENCES usuario(id),
  motivo_cancelamento  text,
  CONSTRAINT ck_venda_cancelamento CHECK (
    (status = 'CONCLUIDA' AND cancelada_em IS NULL AND motivo_cancelamento IS NULL) OR
    (status = 'CANCELADA' AND cancelada_em IS NOT NULL AND length(btrim(motivo_cancelamento)) >= 3)
  )
);
CREATE INDEX idx_venda_criado_em ON venda (criado_em DESC);

-- Itens: preço de tabela e custo ficam CONGELADOS no momento da venda (margem correta no futuro).
CREATE TABLE venda_item (
  id             bigserial PRIMARY KEY,
  venda_id       uuid NOT NULL REFERENCES venda(id),
  produto_id     uuid NOT NULL REFERENCES produto(id),
  quantidade     integer NOT NULL CHECK (quantidade > 0),
  preco_tabela   numeric(12,2) CHECK (preco_tabela IS NULL OR preco_tabela >= 0),
  preco_cobrado  numeric(12,2) NOT NULL CHECK (preco_cobrado >= 0),
  custo          numeric(12,2) CHECK (custo IS NULL OR custo >= 0),
  motivo_preco   text,
  -- Qualquer diferença entre o cobrado e a tabela (ou tabela ausente) exige motivo.
  CONSTRAINT ck_venda_item_motivo_preco CHECK (
    (preco_tabela IS NOT NULL AND preco_cobrado = preco_tabela) OR length(btrim(motivo_preco)) >= 3
  )
);
CREATE INDEX idx_venda_item_venda ON venda_item (venda_id);
CREATE INDEX idx_venda_item_produto ON venda_item (produto_id);

CREATE FUNCTION bloquear_alteracao_venda() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% é imutável: cancele a venda com motivo', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_venda_sem_delete BEFORE DELETE ON venda
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_venda();
CREATE TRIGGER trg_venda_item_imutavel BEFORE UPDATE OR DELETE ON venda_item
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_venda();

-- Down Migration
DROP TABLE venda_item;
DROP TABLE venda;
DROP FUNCTION bloquear_alteracao_venda();
