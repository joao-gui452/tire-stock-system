#!/usr/bin/env bash
# Backup do banco de produção. Roda no servidor (fora do container), pelo cron, uma vez por dia:
#   30 3 * * * /opt/services/borracharia/scripts/ops/backup-postgres.sh >> /backup/borracharia/backup.log 2>&1
# Configuração no .env: BACKUP_DIR, BACKUP_RETENCAO_DIAS, BACKUP_REMOTO, BACKUP_REMOTO_RETENCAO_DIAS, AVISO_FALHA_URL.
# Sai com código diferente de zero em qualquer falha. Backup antigo só é apagado depois de um novo dar certo.
set -euo pipefail
source "$(dirname "$0")/comum.sh"
umask 077 # os arquivos têm dados de clientes: só o dono lê

PARCIAL=""
ao_sair() {
  local codigo=$?
  [ -z "$PARCIAL" ] || rm -f "$PARCIAL"
  [ "$codigo" -eq 0 ] || avisar_falha "o backup"
  exit "$codigo"
}
trap ao_sair EXIT

DIR="$(ler_env BACKUP_DIR)"
DIAS="$(ler_env BACKUP_RETENCAO_DIAS 14)"
REMOTO="$(ler_env BACKUP_REMOTO)"
REMOTO_DIAS="$(ler_env BACKUP_REMOTO_RETENCAO_DIAS 60)"
[ -n "$DIR" ] || falhar "BACKUP_DIR não definido no .env"
[[ "$DIAS" =~ ^[1-9][0-9]*$ && "$REMOTO_DIAS" =~ ^[1-9][0-9]*$ ]] || falhar "retenção deve ser um número de dias maior que zero"
mkdir -p "$DIR" || falhar "não consegui criar $DIR"

exec 9>"$DIR/.trava"
flock -n 9 || falhar "já existe um backup em andamento"

NOME="borracharia-pg-$(date +%Y%m%d-%H%M%S).dump"
PARCIAL="$DIR/.$NOME.parcial"

no_banco 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$PARCIAL" || falhar "o pg_dump falhou"

# Um arquivo cortado ou vazio não passa daqui. A prova completa é restaurar-postgres.sh --teste.
INDICE="$(no_banco_com_entrada 'pg_restore --list' < "$PARCIAL")" || falhar "o arquivo gerado não é um backup legível"
grep -q 'TABLE DATA public movimento_estoque' <<<"$INDICE" || falhar "o backup não contém o estoque: o banco está vazio ou é o errado"

mv "$PARCIAL" "$DIR/$NOME"
find "$DIR" -maxdepth 1 -type f -name 'borracharia-pg-*.dump' -mmin "+$((DIAS * 1440))" -delete
registrar "backup local ok: $DIR/$NOME ($(stat -c %s "$DIR/$NOME") bytes)"

if [ -n "$REMOTO" ]; then
  command -v rclone >/dev/null || falhar "BACKUP_REMOTO está definido, mas o rclone não está instalado (o backup local foi feito)"
  rclone copyto "$DIR/$NOME" "$REMOTO/$NOME" || falhar "a cópia para fora da VPS falhou (o backup local foi feito)"
  rclone delete "$REMOTO" --include 'borracharia-pg-*.dump' --min-age "${REMOTO_DIAS}d" || falhar "não consegui apagar cópias antigas em $REMOTO"
  registrar "cópia externa ok: $REMOTO/$NOME"
fi
