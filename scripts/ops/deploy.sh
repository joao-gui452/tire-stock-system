#!/usr/bin/env bash
# Publica em produção a versão que está nesta pasta (o commit atual do git).
#
#   deploy.sh                    constrói as imagens e publica
#   deploy.sh --sem-build        publica imagens que já existem com a tag deste commit
#   deploy.sh --voltar VERSAO    volta para uma versão já construída (não mexe no banco)
#
# Ordem: construir -> backup -> migration -> trocar os containers. Se qualquer passo antes da troca
# falhar, o que está no ar continua no ar, sem alteração.
set -euo pipefail
source "$(dirname "$0")/comum.sh"

MODO="${1:-}"
case "$MODO" in ""|--sem-build|--voltar) ;; *) falhar "uso: $0 [--sem-build | --voltar VERSAO]" ;; esac
IMAGENS=(borracharia-api borracharia-web)

[ $(( 0$(stat -c %a "$ARQUIVO_ENV") & 077 )) -eq 0 ] || falhar "outros usuários conseguem ler $ARQUIVO_ENV. Rode: chmod 600 $ARQUIVO_ENV"

if [ "$MODO" = "--voltar" ]; then
  VERSAO="${2:-}"; [ -n "$VERSAO" ] || falhar "diga a versão. Disponíveis: docker image ls borracharia-api"
else
  [ -z "$(git status --porcelain)" ] || falhar "há arquivos alterados fora do git; a versão publicada não seria a do commit"
  VERSAO="$(git rev-parse --short=12 HEAD)"
fi
export IMAGE_TAG="$VERSAO"
docker compose config --quiet || falhar "configuração inválida (veja acima); nada foi alterado"

ANTERIOR="$(docker compose ps -aq borracharia-api | head -1 | xargs -r docker inspect --format '{{index .Config.Labels "borracharia.versao"}}')"

if [ -z "$MODO" ]; then
  registrar "construindo a versão $VERSAO (na primeira vez leva alguns minutos)"
  docker compose build borracharia-api borracharia-web || falhar "o build falhou; nada foi alterado"
fi
for i in "${IMAGENS[@]}"; do
  docker image inspect "$i:$VERSAO" >/dev/null 2>&1 || falhar "não existe a imagem $i:$VERSAO nesta máquina; nada foi alterado"
done

if [ "$MODO" != "--voltar" ]; then
  # --no-recreate: um banco que já está no ar não é reiniciado aqui.
  docker compose up -d --wait --no-recreate borracharia-db || falhar "o banco não subiu; veja: docker compose logs borracharia-db"
  if [ "$(no_banco 'psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT to_regclass('"'public.pgmigrations'"') IS NOT NULL"')" = t ]; then
    registrar "backup antes de mexer no banco"
    bash scripts/ops/backup-postgres.sh || falhar "sem backup não há deploy; nada foi alterado"
  fi
  registrar "aplicando migrations"
  docker compose run --rm -T borracharia-migracao </dev/null \
    || falhar "a migration falhou e foi desfeita; a versão anterior continua no ar"
fi

# `atual` é a tag que o Compose usa por padrão: um `docker compose up -d` manual sobe sempre a última publicada.
for i in "${IMAGENS[@]}"; do docker tag "$i:$VERSAO" "$i:atual"; done
unset IMAGE_TAG

registrar "trocando os containers"
if ! docker compose up -d --wait --wait-timeout 180 borracharia-api borracharia-web; then
  docker compose logs --tail 40 borracharia-api borracharia-web >&2 || true
  falhar "a versão $VERSAO não ficou pronta (logs acima). Para voltar: scripts/ops/deploy.sh --voltar ${ANTERIOR:-VERSAO_ANTERIOR}"
fi
registrar "versão $VERSAO no ar (antes: ${ANTERIOR:-nenhuma})"
