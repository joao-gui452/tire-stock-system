-- Up Migration
-- Entrada de estoque pelo XML da NF-e. A nota nasce PENDENTE (revisão, não mexe no estoque) e termina
-- CONFIRMADA (gerou uma compra) ou DESCARTADA. Depois disso é imutável.

-- CNPJ do fornecedor (reconhece o emitente da nota). As 12 primeiras posições podem ter letras (NT Conjunta 2025.001).
ALTER TABLE fornecedor ADD COLUMN cnpj text
  CONSTRAINT ck_fornecedor_cnpj CHECK (cnpj IS NULL OR cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$');
CREATE UNIQUE INDEX uq_fornecedor_cnpj ON fornecedor (cnpj) WHERE cnpj IS NOT NULL;

-- Código de barras (GTIN/EAN) da unidade de estoque, aprendido ao confirmar notas.
ALTER TABLE produto ADD COLUMN ean text
  CONSTRAINT ck_produto_ean CHECK (ean IS NULL OR ean ~ '^([0-9]{8}|[0-9]{12,14})$');
CREATE UNIQUE INDEX uq_produto_ean ON produto (ean) WHERE ean IS NOT NULL;

CREATE TABLE nota_fiscal (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave_acesso       text NOT NULL CHECK (chave_acesso ~ '^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$'),
  numero             integer NOT NULL CHECK (numero > 0),
  serie              integer NOT NULL CHECK (serie >= 0),
  emitida_em         timestamptz NOT NULL,
  protocolo          text NOT NULL,
  emitente_cnpj      text NOT NULL,
  emitente_nome      text NOT NULL,
  destinatario_documento text,
  destinatario_nome  text,
  -- false = LOJA_CNPJ não estava configurado quando a nota foi enviada.
  destinatario_conferido boolean NOT NULL,
  valor_total        numeric(15,2) NOT NULL CHECK (valor_total >= 0),
  -- Fornecedor escolhido, ou os dados do que será cadastrado ao confirmar (nunca os dois).
  fornecedor_id      uuid REFERENCES fornecedor(id),
  fornecedor_novo    jsonb,
  -- O que entra no custo.
  incluir_frete      boolean NOT NULL DEFAULT true,
  incluir_ipi        boolean NOT NULL DEFAULT true,
  incluir_st         boolean NOT NULL DEFAULT true,
  status             text NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'CONFIRMADA', 'DESCARTADA')),
  xml_sha256         text NOT NULL,
  -- XML original, guardado porque o documento fiscal precisa ser conservado pela loja.
  xml_original       text NOT NULL,
  usuario_id         uuid NOT NULL REFERENCES usuario(id),
  criado_em          timestamptz NOT NULL DEFAULT now(),
  compra_id          uuid UNIQUE REFERENCES compra(id),
  finalizada_em      timestamptz,
  finalizada_por     uuid REFERENCES usuario(id),
  motivo_final       text CHECK (motivo_final IS NULL OR length(btrim(motivo_final)) >= 3),
  CONSTRAINT ck_nota_fornecedor CHECK (fornecedor_id IS NULL OR fornecedor_novo IS NULL),
  CONSTRAINT ck_nota_status CHECK (
    (status = 'PENDENTE' AND compra_id IS NULL AND finalizada_em IS NULL AND motivo_final IS NULL)
    OR (status = 'CONFIRMADA' AND compra_id IS NOT NULL AND fornecedor_id IS NOT NULL AND finalizada_em IS NOT NULL AND motivo_final IS NOT NULL)
    OR (status = 'DESCARTADA' AND compra_id IS NULL AND finalizada_em IS NOT NULL AND motivo_final IS NOT NULL)
  )
);
-- Uma nota só entra uma vez. A descartada não conta: pode ser enviada de novo (vira outra linha, a antiga fica no histórico).
CREATE UNIQUE INDEX uq_nota_fiscal_chave ON nota_fiscal (chave_acesso) WHERE status <> 'DESCARTADA';
CREATE INDEX idx_nota_fiscal_criado_em ON nota_fiscal (criado_em DESC);

CREATE TABLE nota_fiscal_item (
  id                 bigserial PRIMARY KEY,
  nota_fiscal_id     uuid NOT NULL REFERENCES nota_fiscal(id),
  n_item             integer NOT NULL CHECK (n_item BETWEEN 1 AND 990),
  codigo_fornecedor  text NOT NULL,
  ean                text,
  ean_tributavel     text,
  descricao          text NOT NULL,
  ncm                text NOT NULL,
  cfop               text NOT NULL,
  unidade            text NOT NULL,
  quantidade         numeric(15,4) NOT NULL CHECK (quantidade > 0),
  quantidade_tributavel numeric(15,4) NOT NULL CHECK (quantidade_tributavel > 0),
  valor_unitario     numeric(21,10) NOT NULL CHECK (valor_unitario >= 0),
  valor_produto      numeric(15,2) NOT NULL CHECK (valor_produto >= 0),
  -- Parcelas do item já com o rateio do que veio só no total da nota.
  valor_desconto     numeric(15,2) NOT NULL DEFAULT 0 CHECK (valor_desconto >= 0),
  valor_frete        numeric(15,2) NOT NULL DEFAULT 0 CHECK (valor_frete >= 0),
  valor_seguro       numeric(15,2) NOT NULL DEFAULT 0 CHECK (valor_seguro >= 0),
  valor_outras       numeric(15,2) NOT NULL DEFAULT 0 CHECK (valor_outras >= 0),
  valor_ipi          numeric(15,2) NOT NULL DEFAULT 0 CHECK (valor_ipi >= 0),
  valor_st           numeric(15,2) NOT NULL DEFAULT 0 CHECK (valor_st >= 0),
  compoe_total       boolean NOT NULL DEFAULT true,
  -- Decisão da revisão.
  destino            text NOT NULL DEFAULT 'PENDENTE' CHECK (destino IN ('PENDENTE', 'PRODUTO', 'NOVO', 'IGNORADO')),
  metodo             text CHECK (metodo IN ('APELIDO', 'EAN', 'CODIGO', 'MANUAL')),
  produto_id         uuid REFERENCES produto(id),
  produto_novo       jsonb,
  motivo_ignorar     text CHECK (motivo_ignorar IS NULL OR length(btrim(motivo_ignorar)) >= 3),
  fator_conversao    numeric(10,4) NOT NULL DEFAULT 1 CHECK (fator_conversao > 0),
  -- false = a unidade da nota não é "unidade" e ninguém disse ainda quantas vêm em cada uma.
  fator_conferido    boolean NOT NULL DEFAULT false,
  -- Mudança grande de custo conferida: de quanto para quanto (se um dos dois mudar, pede de novo).
  custo_conferido_de   numeric(12,2),
  custo_conferido_para numeric(12,2),
  -- Congelados ao confirmar.
  quantidade_final   integer CHECK (quantidade_final > 0),
  custo_final        numeric(12,2) CHECK (custo_final >= 0),
  CONSTRAINT uq_nota_fiscal_item UNIQUE (nota_fiscal_id, n_item),
  CONSTRAINT ck_nota_item_destino CHECK (
    (destino = 'PENDENTE' AND produto_id IS NULL AND produto_novo IS NULL AND motivo_ignorar IS NULL)
    OR (destino = 'PRODUTO' AND produto_id IS NOT NULL AND produto_novo IS NULL AND motivo_ignorar IS NULL)
    OR (destino = 'NOVO' AND produto_novo IS NOT NULL AND motivo_ignorar IS NULL)
    OR (destino = 'IGNORADO' AND produto_id IS NULL AND produto_novo IS NULL AND motivo_ignorar IS NOT NULL)
  )
);
CREATE INDEX idx_nota_fiscal_item_produto ON nota_fiscal_item (produto_id) WHERE produto_id IS NOT NULL;

-- "O código X do fornecedor Y é o produto Z, e cada CX tem N unidades": aprendido ao confirmar.
CREATE TABLE produto_fornecedor_apelido (
  id                 bigserial PRIMARY KEY,
  fornecedor_id      uuid NOT NULL REFERENCES fornecedor(id),
  codigo_fornecedor  text NOT NULL,
  produto_id         uuid NOT NULL REFERENCES produto(id),
  fator_conversao    numeric(10,4) NOT NULL CHECK (fator_conversao > 0),
  unidade            text NOT NULL,
  descricao          text NOT NULL,
  atualizado_por     uuid REFERENCES usuario(id),
  atualizado_em      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_apelido_fornecedor_codigo UNIQUE (fornecedor_id, codigo_fornecedor)
);
CREATE INDEX idx_apelido_produto ON produto_fornecedor_apelido (produto_id);

CREATE FUNCTION bloquear_alteracao_nota() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status <> 'PENDENTE' THEN
    RAISE EXCEPTION 'nota_fiscal finalizada é imutável: corrija o estoque com um AJUSTE com motivo';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_nota_fiscal_imutavel BEFORE UPDATE OR DELETE ON nota_fiscal
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_nota();

CREATE FUNCTION bloquear_alteracao_nota_item() RETURNS trigger AS $$
DECLARE
  situacao text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'nota_fiscal_item não pode ser apagado';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.nota_fiscal_id <> OLD.nota_fiscal_id THEN
    RAISE EXCEPTION 'nota_fiscal_item não muda de nota';
  END IF;
  SELECT status INTO situacao FROM nota_fiscal WHERE id = NEW.nota_fiscal_id;
  IF situacao <> 'PENDENTE' THEN
    RAISE EXCEPTION 'nota_fiscal_item de nota finalizada é imutável';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_nota_fiscal_item_imutavel BEFORE INSERT OR UPDATE OR DELETE ON nota_fiscal_item
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_nota_item();

-- Down Migration
DROP TABLE produto_fornecedor_apelido;
DROP TABLE nota_fiscal_item;
DROP TABLE nota_fiscal;
DROP FUNCTION bloquear_alteracao_nota_item();
DROP FUNCTION bloquear_alteracao_nota();
DROP INDEX uq_produto_ean;
ALTER TABLE produto DROP COLUMN ean;
DROP INDEX uq_fornecedor_cnpj;
ALTER TABLE fornecedor DROP COLUMN cnpj;
