-- Up Migration
-- Categorias deixam de ser uma lista fixa e ganham atributos próprios (amperagem da bateria, aro da roda…).

CREATE TABLE categoria (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       text NOT NULL CHECK (length(btrim(nome)) BETWEEN 2 AND 60 AND nome = btrim(nome)),
  -- Categorias com o mesmo grupo aparecem na mesma aba (ex.: "Pneu" e "Pneu remold" em "Pneus").
  grupo      text CHECK (grupo IS NULL OR (length(btrim(grupo)) BETWEEN 2 AND 60 AND grupo = btrim(grupo))),
  ordem      integer NOT NULL DEFAULT 0,
  ativa      boolean NOT NULL DEFAULT true,
  criada_em  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_categoria_nome ON categoria (lower(btrim(nome)));
-- Alvo da FK de compatibilidade produto.categoria → categoria.nome (nome exato).
ALTER TABLE categoria ADD CONSTRAINT uq_categoria_nome_exato UNIQUE (nome);

CREATE TABLE categoria_atributo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id  uuid NOT NULL REFERENCES categoria(id),
  -- Identificador estável (usado como chave em produto.atributos); nunca muda depois de criado.
  chave         text NOT NULL CHECK (chave ~ '^[a-z][a-z0-9_]{0,39}$'),
  rotulo        text NOT NULL CHECK (length(btrim(rotulo)) BETWEEN 1 AND 40),
  tipo          text NOT NULL CHECK (tipo IN ('texto', 'numero', 'lista')),
  opcoes        jsonb,
  sufixo        text CHECK (sufixo IS NULL OR length(sufixo) <= 12),
  obrigatorio   boolean NOT NULL DEFAULT false,
  ordem         integer NOT NULL DEFAULT 0,
  ativo         boolean NOT NULL DEFAULT true,
  CONSTRAINT ck_categoria_atributo_opcoes CHECK (
    (tipo = 'lista' AND opcoes IS NOT NULL AND jsonb_typeof(opcoes) = 'array' AND jsonb_array_length(opcoes) > 0)
    OR (tipo <> 'lista' AND opcoes IS NULL)
  )
);
CREATE UNIQUE INDEX uq_categoria_atributo_chave ON categoria_atributo (categoria_id, chave);

INSERT INTO categoria (nome, grupo, ordem) VALUES
  ('Pneu', 'Pneus', 1),
  ('Pneu remold', 'Pneus', 2),
  ('Câmara de ar', NULL, 3),
  ('Bateria', NULL, 4),
  ('Óleo', NULL, 5),
  ('Roda', NULL, 6),
  ('Outros', NULL, 7);

INSERT INTO categoria_atributo (categoria_id, chave, rotulo, tipo, opcoes, sufixo, ordem)
SELECT c.id, a.chave, a.rotulo, a.tipo, a.opcoes::jsonb, a.sufixo, a.ordem
FROM categoria c
JOIN (VALUES
  ('Pneu',         'aro',          'Aro',          'numero', NULL,               '"',   1),
  ('Pneu',         'largura',      'Largura',      'numero', NULL,               ' mm', 2),
  ('Pneu',         'perfil',       'Perfil',       'numero', NULL,               '%',   3),
  ('Pneu remold',  'aro',          'Aro',          'numero', NULL,               '"',   1),
  ('Pneu remold',  'largura',      'Largura',      'numero', NULL,               ' mm', 2),
  ('Pneu remold',  'perfil',       'Perfil',       'numero', NULL,               '%',   3),
  ('Bateria',      'amperagem',    'Amperagem',    'numero', NULL,               ' A',  1),
  ('Bateria',      'marca',        'Marca',        'texto',  NULL,               NULL,  2),
  ('Óleo',         'viscosidade',  'Viscosidade',  'texto',  NULL,               NULL,  1),
  ('Câmara de ar', 'aro',          'Aro',          'numero', NULL,               '"',   1),
  ('Câmara de ar', 'aplicacao',    'Aplicação',    'lista',  '["Carro","Moto"]', NULL,  2),
  ('Roda',         'aro',          'Aro',          'numero', NULL,               '"',   1)
) AS a (categoria, chave, rotulo, tipo, opcoes, sufixo, ordem) ON a.categoria = c.nome;

ALTER TABLE produto
  ADD COLUMN categoria_id uuid REFERENCES categoria(id),
  ADD COLUMN atributos jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(atributos) = 'object');

-- Produtos cuja categoria texto não existe (não deveria acontecer) viram "Outros".
UPDATE produto p SET categoria_id = COALESCE(
  (SELECT c.id FROM categoria c WHERE lower(btrim(c.nome)) = lower(btrim(p.categoria))),
  (SELECT c.id FROM categoria c WHERE c.nome = 'Outros'));
UPDATE produto p SET categoria = c.nome FROM categoria c WHERE c.id = p.categoria_id;
ALTER TABLE produto ALTER COLUMN categoria_id SET NOT NULL;
CREATE INDEX idx_produto_categoria_id ON produto (categoria_id);

-- Backfill dos atributos com as mesmas regras de backend/src/categorias/extrair-atributos.ts
-- (\y = limite de palavra no Postgres; (?i) = ignora caixa).
WITH base AS (
  SELECT p.id, c.nome AS cat, p.nome,
    COALESCE(regexp_match(p.nome, '(\d{3})\s*/\s*(\d{2})\s*R\s*(\d{2})', 'i'),
             regexp_match(p.nome, '\y(\d{3})(\d{2})(\d{2})\y')) AS med,
    regexp_match(p.nome, '\y(\d{3})\s*R\s*(\d{2})\y', 'i') AS med_sem_perfil,
    regexp_match(p.nome, '\y(\d{2,3})\s*A(?:h)?\y', 'i') AS amp,
    regexp_match(p.nome, '^Bateria\s+(\S+)', 'i') AS marca,
    regexp_match(p.nome, '\y(\d{1,2})\s*W\s*-?\s*(\d{2})\y', 'i') AS visc,
    regexp_match(p.nome, '\y(W\d{2})\y', 'i') AS visc_w,
    regexp_match(p.nome, '^Câmara de ar\s+(\d{2})\y', 'i') AS aro_camara,
    regexp_match(p.nome, '\yAro\s+(\d{2})\y', 'i') AS aro_roda
  FROM produto p JOIN categoria c ON c.id = p.categoria_id
), attrs AS (
  SELECT id, CASE
    WHEN cat IN ('Pneu', 'Pneu remold') THEN
      CASE
        WHEN med IS NOT NULL THEN jsonb_build_object('largura', med[1]::int, 'perfil', med[2]::int, 'aro', med[3]::int)
        WHEN med_sem_perfil IS NOT NULL THEN jsonb_build_object('largura', med_sem_perfil[1]::int, 'aro', med_sem_perfil[2]::int)
        ELSE '{}'::jsonb
      END
    WHEN cat = 'Bateria' THEN
      jsonb_strip_nulls(jsonb_build_object('amperagem', amp[1]::int, 'marca', marca[1]))
    WHEN cat = 'Óleo' THEN
      CASE
        WHEN visc IS NOT NULL THEN jsonb_build_object('viscosidade', visc[1] || 'W-' || visc[2])
        WHEN visc_w IS NOT NULL THEN jsonb_build_object('viscosidade', upper(visc_w[1]))
        ELSE '{}'::jsonb
      END
    WHEN cat = 'Câmara de ar' THEN
      jsonb_strip_nulls(jsonb_build_object(
        'aro', aro_camara[1]::int,
        'aplicacao', CASE WHEN nome ~* '\ymoto\y|\y(MG|RG|MJ)-\d{2}\y' THEN 'Moto' ELSE 'Carro' END))
    WHEN cat = 'Roda' THEN
      jsonb_strip_nulls(jsonb_build_object('aro', aro_roda[1]::int))
    ELSE '{}'::jsonb
  END AS valor
  FROM base
)
UPDATE produto p SET atributos = a.valor FROM attrs a WHERE a.id = p.id;

-- Compatibilidade: produto.categoria (nome) continua existindo, derivado de categoria_id.
-- Inserts antigos que só informam o nome continuam funcionando (o id é resolvido pelo nome).
CREATE FUNCTION produto_sincronizar_categoria() RETURNS trigger AS $$
BEGIN
  IF NEW.categoria_id IS NULL THEN
    SELECT id INTO NEW.categoria_id FROM categoria WHERE lower(btrim(nome)) = lower(btrim(NEW.categoria));
    IF NEW.categoria_id IS NULL THEN
      RAISE EXCEPTION 'Categoria "%" não existe', NEW.categoria USING ERRCODE = '23503';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.categoria IS DISTINCT FROM OLD.categoria AND NEW.categoria_id IS NOT DISTINCT FROM OLD.categoria_id THEN
    -- Mudou só o nome (texto): resolve o novo id.
    SELECT id INTO NEW.categoria_id FROM categoria WHERE lower(btrim(nome)) = lower(btrim(NEW.categoria));
    IF NEW.categoria_id IS NULL THEN
      RAISE EXCEPTION 'Categoria "%" não existe', NEW.categoria USING ERRCODE = '23503';
    END IF;
  END IF;
  SELECT nome INTO NEW.categoria FROM categoria WHERE id = NEW.categoria_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_produto_sincronizar_categoria
  BEFORE INSERT OR UPDATE OF categoria, categoria_id ON produto
  FOR EACH ROW EXECUTE FUNCTION produto_sincronizar_categoria();

-- Renomear a categoria atualiza o nome espelhado nos produtos.
CREATE FUNCTION categoria_propagar_nome() RETURNS trigger AS $$
BEGIN
  UPDATE produto SET categoria = NEW.nome WHERE categoria_id = NEW.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_categoria_propagar_nome
  AFTER UPDATE OF nome ON categoria
  FOR EACH ROW WHEN (OLD.nome IS DISTINCT FROM NEW.nome)
  EXECUTE FUNCTION categoria_propagar_nome();

-- Down Migration
DROP TRIGGER trg_categoria_propagar_nome ON categoria;
DROP FUNCTION categoria_propagar_nome();
DROP TRIGGER trg_produto_sincronizar_categoria ON produto;
DROP FUNCTION produto_sincronizar_categoria();
DROP INDEX idx_produto_categoria_id;
ALTER TABLE produto DROP COLUMN atributos, DROP COLUMN categoria_id;
DROP TABLE categoria_atributo;
DROP TABLE categoria;
