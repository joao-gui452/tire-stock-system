-- Up Migration
-- Assistente de IA: a IA nunca grava dado de negócio; só cria PROPOSTAS que o usuário confirma.

CREATE TABLE conversa (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id    uuid NOT NULL REFERENCES usuario(id),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_conversa_usuario ON conversa (usuario_id, atualizado_em DESC);

-- Guardamos só o texto das trocas (nunca imagens nem blocos de raciocínio/ferramentas).
CREATE TABLE mensagem (
  id          bigserial PRIMARY KEY,
  conversa_id uuid NOT NULL REFERENCES conversa(id) ON DELETE CASCADE,
  papel       text NOT NULL CHECK (papel IN ('user', 'assistant')),
  texto       text NOT NULL CHECK (length(texto) > 0),
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_mensagem_conversa ON mensagem (conversa_id, id);

CREATE TABLE proposta_ia (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversa_id   uuid REFERENCES conversa(id) ON DELETE SET NULL,
  usuario_id    uuid NOT NULL REFERENCES usuario(id),
  tipo          text NOT NULL CHECK (tipo IN ('LANCAR_COMPRA', 'AJUSTAR_ESTOQUE', 'ALTERAR_PRECO')),
  titulo        text NOT NULL,
  resumo        text NOT NULL,
  payload       jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'CONFIRMADA', 'RECUSADA', 'EXPIRADA')),
  erro          text,
  criada_em     timestamptz NOT NULL DEFAULT now(),
  resolvida_em  timestamptz,
  resolvida_por uuid REFERENCES usuario(id),
  CONSTRAINT ck_proposta_resolucao CHECK ((status = 'PENDENTE') = (resolvida_em IS NULL))
);
CREATE INDEX idx_proposta_ia_usuario_status ON proposta_ia (usuario_id, status, criada_em DESC);

-- Gasto estimado por dia (dia = data local do negócio, calculada pela API).
CREATE TABLE consumo_ia (
  dia                    date PRIMARY KEY,
  requisicoes            integer NOT NULL DEFAULT 0,
  tokens_entrada         bigint NOT NULL DEFAULT 0,
  tokens_saida           bigint NOT NULL DEFAULT 0,
  tokens_cache_leitura   bigint NOT NULL DEFAULT 0,
  tokens_cache_escrita   bigint NOT NULL DEFAULT 0,
  custo_usd              numeric(12,6) NOT NULL DEFAULT 0 CHECK (custo_usd >= 0)
);

-- Down Migration
DROP TABLE consumo_ia;
DROP TABLE proposta_ia;
DROP TABLE mensagem;
DROP TABLE conversa;
