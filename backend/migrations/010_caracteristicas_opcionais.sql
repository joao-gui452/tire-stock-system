-- Up Migration
-- Características opcionais e "não se aplica". As duas colunas têm valor padrão: a versão anterior do sistema,
-- que não as conhece, continua gravando produtos e categorias normalmente.

-- false = aparece no cadastro e na tabela, mas não conta em Cadastros incompletos.
ALTER TABLE categoria_atributo ADD COLUMN cobrar boolean NOT NULL DEFAULT true;

-- Chaves das características que não servem para o produto (ex.: 185 R14 não tem perfil).
ALTER TABLE produto ADD COLUMN atributos_na text[] NOT NULL DEFAULT '{}'
  CONSTRAINT ck_produto_atributos_na CHECK (array_position(atributos_na, NULL) IS NULL);

-- Down Migration
ALTER TABLE produto DROP COLUMN atributos_na;
ALTER TABLE categoria_atributo DROP COLUMN cobrar;
