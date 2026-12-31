#!/usr/bin/env bash
# Aplica o plano de características dos produtos (docs/DEPLOY.md, seção 13). Sem --gravar, só mostra a prévia.
#
#   aplicar-caracteristicas.sh [--banco COPIA] /caminho/plano.json --leva A|B [--gravar] [--usuario email] [--motivo "..."]
#
# --banco COPIA   ensaia num banco criado por restaurar-postgres.sh --novo-banco; o banco em uso não é tocado.
# --gravar        no banco em uso, faz um backup antes. O plano inverso fica na mesma pasta do plano.
set -euo pipefail
PASTA_DE_QUEM_CHAMOU="$PWD"
source "$(dirname "$0")/comum.sh"

BANCO=""
if [ "${1:-}" = "--banco" ]; then
  BANCO="${2:-}"; shift 2 || falhar "diga o nome da cópia depois de --banco"
  [[ "$BANCO" =~ ^[a-z][a-z0-9_]{2,50}$ ]] || falhar "nome de banco inválido: $BANCO"
  [ "$BANCO" != "$(ler_env POSTGRES_DB borracharia)" ] || falhar "$BANCO é o banco em uso, não uma cópia. Para aplicar nele, tire o --banco"
fi
{ [ $# -ge 1 ] && [[ "$1" != -* ]]; } || falhar "uso: $0 [--banco COPIA] plano.json --leva A|B [--gravar]"
PLANO="$1"; shift
[[ "$PLANO" = /* ]] || PLANO="$PASTA_DE_QUEM_CHAMOU/$PLANO"
[ -f "$PLANO" ] || falhar "não achei o plano: $PLANO"

if [ -n "$BANCO" ]; then
  # Vale só para os containers avulsos daqui. --no-deps em todos: sem ele o Compose recriaria o banco em uso.
  export POSTGRES_DB="$BANCO"
  registrar "preparando a cópia $BANCO (migrations e permissões)"
  docker compose run --rm -T --no-deps borracharia-migracao </dev/null || falhar "não consegui preparar a cópia $BANCO"
elif [[ " $* " = *" --gravar "* ]]; then
  registrar "backup antes de gravar"
  bash scripts/ops/backup-postgres.sh || falhar "sem backup não gravo; nada foi alterado"
fi

# Só a pasta do plano entra no container, e com o usuário de quem chamou: é ele o dono do plano inverso.
docker compose run --rm -T --no-deps --user "$(id -u):$(id -g)" -v "$(dirname "$PLANO"):/plano" borracharia-seed \
  node backend/dist/cli/aplicar-caracteristicas.js "/plano/$(basename "$PLANO")" "$@" </dev/null \
  || falhar "o plano não foi aplicado"
