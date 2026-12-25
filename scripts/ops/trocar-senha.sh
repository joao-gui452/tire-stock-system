#!/usr/bin/env bash
# Troca a senha de um usuário em produção e encerra as sessões dele.
# Uso: scripts/ops/trocar-senha.sh email@exemplo.com "motivo da troca"
set -euo pipefail
source "$(dirname "$0")/comum.sh"
[ $# -eq 2 ] || falhar "uso: $0 email \"motivo\""

read -rsp "Senha nova (mín. 12 caracteres, não aparece na tela): " SENHA; echo
read -rsp "Repita a senha: " REPETIDA; echo
[ "$SENHA" = "$REPETIDA" ] || falhar "as senhas não são iguais"

# Container próprio, e não o da API: ela se recusa a subir enquanto alguém usar a senha de exemplo.
# Pela entrada padrão: não fica no histórico do terminal nem na lista de processos.
printf '%s' "$SENHA" | docker compose run --rm -T borracharia-seed node backend/dist/cli/trocar-senha.js "$1" "$2"
