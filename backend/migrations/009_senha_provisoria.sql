-- Up Migration
-- Senha provisória: vale até esta data e só serve para criar a definitiva no primeiro acesso.
-- Vazio = senha definitiva, que é o caso de todos os usuários que já existem.
ALTER TABLE usuario ADD COLUMN senha_provisoria_expira_em timestamptz;

-- Down Migration
ALTER TABLE usuario DROP COLUMN senha_provisoria_expira_em;
