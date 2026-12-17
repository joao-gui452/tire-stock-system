# Assistente de IA (API)

Regra de ouro: **a IA nunca grava**. Ela consulta dados por ferramentas de leitura e só **propõe** ações
(`propor_compra`, `propor_ajuste_estoque`, `propor_alterar_preco`). Cada proposta fica `PENDENTE` em `proposta_ia`
até o usuário confirmar; a confirmação executa pelos mesmos services das rotas, com as permissões de quem confirmou.

## Ligar
1. Crie uma chave em https://platform.claude.com (Console → API keys).
2. Coloque em `ANTHROPIC_API_KEY` no `.env` do servidor e reinicie a API. Sem a chave, `/assistente/status` devolve
   `ativo: false` e o resto do sistema não é afetado (o resumo diário continua funcionando, sem IA).

## Rotas (`/api/v1`)
- `GET /assistente/status` — ativo?, gasto de hoje e limite diário (US$).
- `POST /assistente/mensagens` — `{conversaId?, texto, imagemBase64?, imagemTipo?}` → `{conversaId, resposta, propostas[]}`.
- `GET /assistente/propostas?status=&conversaId=` · `POST /assistente/propostas/:id/confirmar|recusar`.
- `GET /assistente/resumo-diario` — alertas determinísticos (+ texto amigável pela IA quando há chave, com cache de 1 h).
- `GET /assistente/conversas/:id/mensagens` — histórico em texto.

## Modelos, custo e limites
- Rotina: `ANTHROPIC_MODELO_RAPIDO` (padrão `claude-haiku-5-5`, esforço `low`). Perguntas analíticas e fotos:
  `ANTHROPIC_MODELO_ANALISE` (padrão `claude-sonnet-5-5`, esforço `medium`). Escolha em `assistente/modelo.ts`.
- Prompt caching automático (`cache_control` no topo) + system prompt estático; data e usuário vão na mensagem.
- Gasto estimado por dia em `consumo_ia` (preços em `assistente/precos.ts`, conferidos nas docs em 2026-12-16).
  Ao atingir `ASSISTENTE_LIMITE_DIARIO_USD` (padrão 2) o assistente responde 429 com mensagem clara até o dia seguinte.
- Rate limit por usuário (`ASSISTENTE_RATE_MAX` por `ASSISTENTE_RATE_WINDOW`).

## Decisões
- Só o **texto** das trocas é guardado; imagens, raciocínio e ferramentas não. Cada requisição reconstrói o histórico em texto.
- Funcionário não recebe ferramentas de custo/lucro/análise nem de preço (defesa dupla: não são oferecidas e a execução recusa).
- Confirmação idempotente: UPDATE atômico `PENDENTE → CONFIRMADA`; se a execução falhar, volta a `PENDENTE` com o erro.
  Propostas expiram em 24 h.
- Refusals da IA viram mensagem amigável. Fallback server-side de refusal (beta) não foi ligado.
- A chave e o conteúdo de imagens nunca são logados.
