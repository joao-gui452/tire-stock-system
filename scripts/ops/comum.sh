# Funções compartilhadas pelos scripts de operação. Não é para rodar sozinho: use `source`.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# Estas variáveis são do próprio Docker Compose. Defina-as antes de chamar para usar outra stack (ensaio).
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ARQUIVO_ENV="${COMPOSE_ENV_FILES:-.env}"

registrar() { echo "[$(date '+%F %T')] $*"; }
falhar() { echo "[$(date '+%F %T')] ERRO: $*" >&2; exit 1; }

# Lê UMA variável do .env, sem `source`: valores com espaço (RATE_LIMIT_*_WINDOW=1 minute) virariam comando.
ler_env() {
  local nome="$1" padrao="${2:-}" valor
  valor="${!nome:-$(sed -n "s/^${nome}=//p" "$ARQUIVO_ENV" | tail -1 | tr -d "\"'\r")}"
  echo "${valor:-$padrao}"
}

[ -f "$ARQUIVO_ENV" ] || falhar "não achei $PWD/$ARQUIVO_ENV (modelo: .env.production.example)"

# Comando dentro do container do banco. As credenciais vêm do ambiente do próprio container.
# </dev/null: sem isso o docker engoliria a entrada do script. Para mandar um arquivo, use no_banco_com_entrada.
no_banco_com_entrada() { docker compose exec -T borracharia-db sh -c "$1" sh "${@:2}"; }
no_banco() { no_banco_com_entrada "$@" </dev/null; }
