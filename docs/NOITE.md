# Registro do modo autonomia

Início: 2026-12-16 (noite). Base: `feat/fase-2-integrado` (fase 1 + API e tela de vendas da fase 2 juntas, sem conflitos; typecheck e 31 testes ok).

## Divisão
- Fase 3 (lista de compras): migration 003, worktree `../tire-stock-fase3`, banco `borracharia_f3`, portas 3131/3132.
- Fase 4 (análises e "o que comprar?"): migration 004, `../tire-stock-fase4`, `borracharia_f4`, 3141/3142.
- Fase 5 (clientes): migration 005, `../tire-stock-fase5`, `borracharia_f5`, 3151/3152.
- Fase 6 (assistente de IA): migration 006, depois de integrar 3–5.

## Decisões
- Branches de integração: `feat/fase-2-integrado` (fase 1 + vendas), `feat/fases-3-5-integrado` (PR #8), `feat/fase-6-integrado` (fase 6 inteira).
- Conflitos de integração (server.ts, shared/index.ts, app-shell.tsx) resolvidos mantendo todas as contribuições; navegação mobile = 4–5 itens principais + "Mais".
- Fase 6: a IA só propõe; confirmar executa pelos mesmos services com a permissão do usuário; sem `ANTHROPIC_API_KEY` o assistente fica inativo e o resto funciona.
- Nenhuma chamada real à API da Anthropic foi feita (sem chave).

## Preciso de você
1. Criar chave em platform.claude.com e pôr em `ANTHROPIC_API_KEY` no `.env`.
2. Fazer merge dos PRs na ordem (ver resumo) e rodar `npm run db:migrate`.
3. Testar as telas no celular (nenhuma foi testada em navegador).
4. Preencher custo/preço dos produtos sem dados e ajustar os 6 saldos negativos.
