-- Up Migration
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE usuario (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL CHECK (length(btrim(nome)) >= 2),
  email       text NOT NULL CHECK (email = lower(btrim(email))),
  senha_hash  text NOT NULL,
  papel       text NOT NULL CHECK (papel IN ('DONO', 'FUNCIONARIO')),
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_usuario_email ON usuario (email);

CREATE TABLE refresh_token (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  token_hash  text NOT NULL,
  expira_em   timestamptz NOT NULL,
  revogado_em timestamptz,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_refresh_token_hash ON refresh_token (token_hash);
CREATE INDEX idx_refresh_token_usuario ON refresh_token (usuario_id);

CREATE TABLE fornecedor (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome                  text NOT NULL CHECK (length(btrim(nome)) >= 2),
  contato               text,
  prazo_reposicao_dias  integer NOT NULL DEFAULT 7 CHECK (prazo_reposicao_dias BETWEEN 0 AND 120),
  ativo                 boolean NOT NULL DEFAULT true,
  criado_em             timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_fornecedor_nome ON fornecedor (lower(btrim(nome)));

CREATE TABLE produto (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo          text,
  nome            text NOT NULL CHECK (length(btrim(nome)) >= 2),
  categoria       text NOT NULL,
  veiculo         text,
  unidade         text NOT NULL DEFAULT 'un',
  fornecedor_id   uuid REFERENCES fornecedor(id),
  custo           numeric(12,2) CHECK (custo IS NULL OR custo >= 0),
  preco_tabela    numeric(12,2) CHECK (preco_tabela IS NULL OR preco_tabela >= 0),
  estoque_minimo  integer NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
  ativo           boolean NOT NULL DEFAULT true,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now()
);
-- Nome único (sem diferenciar caixa/espaços): a planilha tinha duplicatas.
CREATE UNIQUE INDEX uq_produto_nome ON produto (lower(btrim(nome)));
CREATE UNIQUE INDEX uq_produto_codigo ON produto (codigo) WHERE codigo IS NOT NULL;
CREATE INDEX idx_produto_categoria ON produto (categoria);

-- Livro-razão do estoque: só INSERT. O saldo é SEMPRE derivado daqui.
CREATE TABLE movimento_estoque (
  id              bigserial PRIMARY KEY,
  produto_id      uuid NOT NULL REFERENCES produto(id),
  tipo            text NOT NULL CHECK (tipo IN ('COMPRA', 'VENDA', 'AJUSTE', 'PERDA', 'INVENTARIO')),
  quantidade      integer NOT NULL CHECK (quantidade <> 0),
  preco_unitario  numeric(12,2) CHECK (preco_unitario IS NULL OR preco_unitario >= 0),
  motivo          text NOT NULL CHECK (length(btrim(motivo)) >= 3),
  usuario_id      uuid REFERENCES usuario(id),
  origem          text NOT NULL DEFAULT 'sistema',
  criado_em       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_movimento_sinal CHECK (
    (tipo IN ('COMPRA', 'INVENTARIO') AND quantidade > 0) OR
    (tipo IN ('VENDA', 'PERDA') AND quantidade < 0) OR
    (tipo = 'AJUSTE')
  )
);
CREATE INDEX idx_movimento_produto_data ON movimento_estoque (produto_id, criado_em DESC);

CREATE FUNCTION bloquear_alteracao_movimento() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'movimento_estoque é imutável: registre um AJUSTE com motivo';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_movimento_imutavel
  BEFORE UPDATE OR DELETE ON movimento_estoque
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_movimento();

CREATE VIEW saldo_estoque AS
  SELECT p.id AS produto_id, COALESCE(SUM(m.quantidade), 0)::integer AS saldo
  FROM produto p
  LEFT JOIN movimento_estoque m ON m.produto_id = p.id
  GROUP BY p.id;

CREATE TABLE auditoria (
  id          bigserial PRIMARY KEY,
  usuario_id  uuid REFERENCES usuario(id),
  entidade    text NOT NULL,
  entidade_id text NOT NULL,
  acao        text NOT NULL,
  antes       jsonb,
  depois      jsonb,
  motivo      text NOT NULL CHECK (length(btrim(motivo)) >= 3),
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_auditoria_entidade ON auditoria (entidade, entidade_id, criado_em DESC);

-- Down Migration
DROP TABLE auditoria;
DROP VIEW saldo_estoque;
DROP TABLE movimento_estoque;
DROP FUNCTION bloquear_alteracao_movimento();
DROP TABLE produto;
DROP TABLE fornecedor;
DROP TABLE refresh_token;
DROP TABLE usuario;
