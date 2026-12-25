#!/usr/bin/env bash
# Restaura um backup SEMPRE num banco novo; o banco em uso nunca é tocado.
#
#   restaurar-postgres.sh --teste [arquivo.dump]
#       Prova que o backup presta: restaura num banco temporário, confere e apaga o temporário.
#       Sem arquivo, usa o mais recente de BACKUP_DIR.
#
#   restaurar-postgres.sh --novo-banco NOME arquivo.dump
#       Restaura num banco NOVO e o deixa pronto. Para passar a usá-lo: POSTGRES_DB=NOME no .env e
#       `docker compose up -d`. Para desfazer: volte o POSTGRES_DB. O banco antigo continua lá.
set -euo pipefail
source "$(dirname "$0")/comum.sh"
uso() { falhar "uso: $0 --teste [arquivo.dump]  |  $0 --novo-banco NOME arquivo.dump"; }

# O teste roda sozinho pelo cron: se falhar, alguém precisa saber.
ao_sair() {
  local codigo=$?
  [ -z "${CRIADO:-}" ] || apagar
  [ "$codigo" -eq 0 ] || [ "${MODO:-}" != --teste ] || avisar_falha "o teste de restauração do backup"
  exit "$codigo"
}
trap ao_sair EXIT
MODO="${1:-}"

case "$MODO" in
  --teste)
    BANCO="restauracao_teste_$(date +%Y%m%d%H%M%S)_$$"
    ARQUIVO="${2:-}"
    if [ -z "$ARQUIVO" ]; then
      DIR="$(ler_env BACKUP_DIR)"
      ARQUIVO="$(find "$DIR" -maxdepth 1 -type f -name 'borracharia-pg-*.dump' | sort | tail -1)"
      [ -n "$ARQUIVO" ] || falhar "nenhum backup em $DIR"
    fi
    ;;
  --novo-banco)
    [ $# -eq 3 ] || uso
    BANCO="$2"; ARQUIVO="$3"
    [[ "$BANCO" =~ ^[a-z][a-z0-9_]{2,50}$ ]] || falhar "nome de banco inválido: use letras minúsculas, números e _"
    ;;
  *) uso ;;
esac
[ -s "$ARQUIVO" ] || falhar "arquivo inexistente ou vazio: $ARQUIVO (use o caminho completo)"

# createdb falha se o banco já existir: é a garantia de nunca restaurar por cima de nada.
no_banco 'createdb -U "$POSTGRES_USER" -- "$1"' "$BANCO" || falhar "não consegui criar o banco $BANCO (já existe?)"
apagar() { no_banco 'dropdb --force -U "$POSTGRES_USER" -- "$1"' "$BANCO" || echo "AVISO: apague à mão o banco $BANCO" >&2; }
CRIADO=sim # se algo falhar, ao_sair apaga: a partir daqui só existe risco para o banco que ESTE script acabou de criar

registrar "restaurando $ARQUIVO no banco novo $BANCO"
no_banco_com_entrada 'pg_restore --exit-on-error --single-transaction --no-owner --no-acl -U "$POSTGRES_USER" -d "$1"' "$BANCO" < "$ARQUIVO" \
  || falhar "o pg_restore falhou: o backup está corrompido ou é de outra versão do Postgres"

consulta() { no_banco 'psql -X -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$1" -c "$2"' "$BANCO" "$1"; }
MIGRATIONS="$(consulta 'SELECT count(*) FROM pgmigrations')"
DONOS="$(consulta "SELECT count(*) FROM usuario WHERE papel = 'DONO' AND ativo")"
TRAVAS="$(consulta "SELECT count(*) FROM pg_trigger WHERE tgrelid = 'movimento_estoque'::regclass AND NOT tgisinternal")"
[ "$MIGRATIONS" -gt 0 ] || falhar "o backup não tem migrations registradas"
[ "$DONOS" -gt 0 ] || falhar "o backup não tem nenhum usuário dono ativo"
[ "$TRAVAS" -gt 0 ] || falhar "a trava que impede alterar o livro de estoque não veio no backup"
registrar "conferido: $MIGRATIONS migrations, $DONOS dono(s)"
consulta "SELECT 'produtos: ' || (SELECT count(*) FROM produto)
  || ' | movimentos: ' || (SELECT count(*) FROM movimento_estoque)
  || ' | último movimento: ' || coalesce((SELECT max(criado_em)::text FROM movimento_estoque), 'nenhum')
  || ' | vendas: ' || (SELECT count(*) FROM venda)
  || ' | clientes: ' || (SELECT count(*) FROM cliente)
  || ' | soma dos saldos: ' || (SELECT coalesce(sum(saldo), 0) FROM saldo_estoque)"

if [ "$MODO" = "--teste" ]; then
  CRIADO=""
  apagar
  registrar "teste de restauração ok; banco temporário apagado"
else
  CRIADO=""
  registrar "banco $BANCO pronto. Para usar: ponha POSTGRES_DB=$BANCO no .env e rode: docker compose up -d"
fi
