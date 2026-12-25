# Fases do projeto

Situação de cada fase: feito, em andamento ou a fazer.

## Fase 1 — Base (feito, PR #1)
- Monorepo, Postgres, migrations, login com refresh rotacionado.
- Produtos e fornecedores (API), estoque como livro-razão imutável, auditoria com motivo.
- Importador da planilha antiga (limpeza + relatório).
- PWA mobile-first: login, início, produtos, movimentação.
- Pendências: campo fornecedor no produto, desativar produto, tela de fornecedores, teste visual.

## Fase 2 — Vendas no balcão (feito, PRs #2 e #3)
- Tela rápida de venda (celular, uma mão): escolher produtos, quantidades, cliente opcional.
- Preço editável na hora; **desconto exige motivo**; guarda preço de tabela, preço cobrado e custo congelado.
- Tabelas `venda` e `venda_item`; a venda gera movimentos VENDA no estoque na mesma transação.
- Cancelar/estornar venda com motivo (gera movimento de volta, nunca apaga).
- Sem formas de pagamento e sem fiado nesta fase.

## Fase 3 — Entrada rápida por lista de compras (feito, PR #6, falta revisão e teste visual)
- Colar texto ("4x 1757013, 2x bateria 60A") ou foto da nota.
- Casa com produtos do cadastro, mostra prévia com pendências e confirma tudo de uma vez (lote com motivo comum).
- Base já existe: `POST /estoque/movimentos` aceita lote.

## Fase 4 — Análises e "o que comprar?" (feito, PR #7, falta revisão e teste visual)
- Margem por produto e por venda; giro de estoque.
- Demanda dinâmica: média ponderada 30/60/90 dias (peso maior nos recentes) → venda por dia.
- Dias de estoque = saldo ÷ venda por dia. Sugestão = demanda no prazo do fornecedor + folga − saldo.
- Lista ordenada por urgência e lucro, com o motivo da sugestão visível.

## Fase 5 — Clientes (feito, PR #5, falta revisão e teste visual)
- Cadastro, histórico de compras, quem comprou o quê, quem sumiu.

## Fase 6 — Assistente de IA (feito, PR #9 e #10, falta revisão e teste visual)
- API da Anthropic com tool use, usando as mesmas rotas e permissões (nunca grava direto).
- Consultas livres; ações viram proposta que o usuário confirma.
- Lê lista de compras (texto/foto), resumo diário, alertas.
- Modelo barato no dia a dia, mais forte em análises; cache de prompt e limite de gasto diário.

## Depois (fora do escopo atual)
Formas de pagamento, relatórios exportáveis, modo offline real.
