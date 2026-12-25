#!/usr/bin/env bash
# Troca a senha de um usuário em produção e encerra as sessões dele. Funciona com a API parada.
#
#   trocar-senha.sh --provisoria email@exemplo.com "motivo"
#       Gera uma senha provisória e a mostra UMA vez neste terminal. A pessoa entra com ela e o sistema a obriga
#       a criar a própria senha. Vale por SENHA_PROVISORIA_HORAS (72, se não mudar no .env).
#
#   trocar-senha.sh email@exemplo.com "motivo"
#       Você digita a senha, que já fica valendo como definitiva.
set -euo pipefail
source "$(dirname "$0")/comum.sh"

OPCAO=()
if [ "${1:-}" = "--provisoria" ]; then OPCAO=(--provisoria); shift; fi
{ [ $# -eq 2 ] && [[ "$1" != -* ]]; } || falhar "uso: $0 [--provisoria] email \"motivo\""

if [ ${#OPCAO[@]} -gt 0 ]; then
  # Direto no terminal, e não na saída padrão: assim a senha não vai parar num arquivo se alguém redirecionar.
  # Conferido antes de trocar, para nunca ficar uma senha que ninguém viu.
  { : > /dev/tty; } 2>/dev/null || falhar "rode num terminal: a senha gerada só aparece nele (pelo ssh, use: ssh -t)"
  # 16 caracteres sorteados entre 31, sem os que se confundem (0/o, 1/i/l): 79 bits.
  SORTEIO="$(head -c 1024 /dev/urandom | LC_ALL=C tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' | cut -c1-16)"
  [ ${#SORTEIO} -eq 16 ] || falhar "não consegui gerar a senha; nada foi alterado"
  SENHA="${SORTEIO:0:4}-${SORTEIO:4:4}-${SORTEIO:8:4}-${SORTEIO:12:4}"
else
  read -rsp "Senha nova (mín. 12 caracteres, não aparece na tela): " SENHA; echo
  read -rsp "Repita a senha: " REPETIDA; echo
  [ "$SENHA" = "$REPETIDA" ] || falhar "as senhas não são iguais"
fi

# Container próprio, e não o da API: ela se recusa a subir enquanto alguém usar a senha de exemplo.
# Pela entrada padrão: não fica no histórico do terminal, na lista de processos nem no log do Docker.
printf '%s' "$SENHA" | docker compose run --rm -T borracharia-seed node backend/dist/cli/trocar-senha.js "$1" "$2" "${OPCAO[@]}" \
  || falhar "a senha não foi trocada"

[ ${#OPCAO[@]} -eq 0 ] || printf '\nSenha provisória de %s (não será mostrada de novo):\n\n    %s\n\n' "$1" "$SENHA" > /dev/tty
