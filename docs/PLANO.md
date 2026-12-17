# Plano: Sistema de Estoque e Vendas da Borracharia JS

**Planilha hoje:** ~128 produtos (pneus, remold, baterias, óleos, câmaras) com preço de fábrica e revenda. Movimentos de entrada/saída com data e quantidade. O estoque é a soma das entradas menos as saídas.

**Stack (mesma da Sirius):** monorepo npm com `backend/` (Fastify 5, TypeScript strict, postgres.js, Zod), `frontend/` (Next.js 15, TanStack Query, Tailwind) e `packages/shared/` (schemas Zod).
- Banco: PostgreSQL 16, com migrations em node-pg-migrate.
- Redis só se precisar. Começo sem ele, porque é uma loja só e não há tempo real pesado.
- Deploy: Docker + Traefik + Cloudflare Tunnel no seu servidor, como na Sirius.
- Auth: JWT com refresh rotacionado, papéis dono e funcionário.

**Padrões copiados da Sirius:** CLAUDE.md com "zero gambiarras", sem valores hardcoded, `.env` na raiz e `ErroAplicacao`. Também um `Vault` de documentação com playbooks e `vault:check`.

## Modelo de dados
- `produtos`: categoria, aro/medida, custo, preço de tabela, estoque mínimo.
- `movimentos`: tabela só de inclusão, com tipo (compra, venda, ajuste, perda), quantidade, preço real, usuário e **motivo obrigatório**. O estoque é derivado dela.
- `vendas` e `venda_itens`: preço cobrado, preço de tabela, desconto e motivo do desconto. O custo é congelado no momento da venda, para a margem ficar correta.
- `clientes`: contato, histórico de compras (sem fiado).
- `auditoria`: quem mudou o quê, quando e por quê.

## Funcionalidades (por fase)
1. **Base:** importar a planilha, CRUD de produtos, login, saldo de estoque.
2. **Vendas no balcão:** tela rápida, preço editável com motivo obrigatório, escolha de cliente.
3. **Entrada rápida por lista de compras:** colar o texto ou foto da nota ("4x 1757013, 2x bateria 60A"). O sistema casa com os produtos, mostra uma prévia e confirma tudo de uma vez.
4. **Análises simples:** margem por produto e por venda, e giro de estoque. Também uma tela "O que comprar?".
5. **Clientes:** histórico, quem comprou o quê e quem sumiu.
6. **Assistente de IA.**

## "O que devo comprar?"
- Demanda dinâmica: média ponderada de vendas dos últimos 30/60/90 dias, com peso maior nos dias recentes. Dá a venda por dia.
- Dias de estoque restantes = saldo ÷ venda por dia.
- Sugestão de compra = demanda no prazo do fornecedor + margem de segurança − saldo.
- Ordenar por urgência e por lucro, com o motivo da sugestão visível.

## IA que administra junto com o usuário
- API da Anthropic com tool use. A IA não escreve no banco direto: ela chama as mesmas rotas do sistema, com as mesmas permissões e validação.
- Consultas ("quanto lucrei com pneu aro 14?") rodam livres. Ações (lançar compra, ajustar preço) viram uma proposta que o usuário confirma.
- Lê a lista de compras em texto ou foto e propõe os lançamentos.
- Resumo diário ("faltam 3 itens, 2 vendas com desconto alto") e alertas.
- Modelo barato (Haiku) para o dia a dia e um mais forte para análises. Cache de prompt e limite de gasto por dia.

## Riscos e decisões a confirmar
- Fornecedor e prazo de reposição entram no cálculo de compra. **Decidido: sim**, haverá cadastro de fornecedores (com prazo de reposição) ligado aos produtos.
- **Decidido:** não terá fiado. Formas de pagamento ficam para uma fase posterior, fora do escopo inicial.
- **Decidido:** frontend como PWA, com foco em responsividade (mobile-first, pensado para o balcão no celular: botões grandes, telas de venda e entrada rápidas com uma mão).
- **Decidido:** a planilha tem muitos erros (#N/A, nomes repetidos), então a importação terá uma etapa de limpeza com prévia e revisão antes de gravar. O sistema deve impedir esses erros na origem: nome de produto único, preços e quantidades validados (sem vazio ou negativo), produto escolhido de lista (nunca digitado livre, sem VLOOKUP) e estoque calculado pelo banco, sem fórmulas frágeis.
