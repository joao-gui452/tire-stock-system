# Borracharia — Instruções para Assistentes de IA

Sistema de estoque, vendas e análises de uma borracharia (loja única). Mesmos padrões da Sirius.

## Regras
- **Zero gambiarras:** ache a causa raiz. Sem `@ts-ignore`, `as any` ou `!` sem justificativa.
- **Nada hardcoded:** configuração só via `.env` da raiz, validada em `backend/src/config/env.ts`. Mantenha `.env.example` atualizado.
- **Frontend:** nunca use `fetch()` relativo em componentes cliente; use o cliente axios do projeto.
- **TypeScript `strict`** em todos os workspaces. Tipos e schemas Zod vêm de `@borracharia/shared`.
- **Erros de negócio** com `ErroAplicacao` (nunca `new Error()` em rotas). Logs com `pino`, sem `console.log`.
- **Dependências:** só quando necessário, e justifique.
- **Sem emojis** na interface, nas mensagens e nos documentos: use ícones do `lucide-react` ou texto.
- Português para o domínio, inglês para infra.

## Regras do negócio (inegociáveis)
- **Todo ato que altera dados exige motivo** (mín. 3 caracteres): movimento de estoque, edição de produto/fornecedor, desconto em venda.
- `movimento_estoque` é um livro-razão **imutável** (trigger bloqueia UPDATE/DELETE). Correção = novo AJUSTE com motivo. O saldo é sempre derivado (view `saldo_estoque`).
- Saldo nunca fica negativo em lançamentos novos (o histórico importado é exceção, só com aviso).
- Nome de produto único (sem diferenciar caixa/espaços). Preços/quantidades validados; produto sempre escolhido de lista.
- Sem fiado. Formas de pagamento ficam para fase posterior.
- A IA nunca grava direto: usa as mesmas rotas, com as mesmas permissões, e ações viram proposta que o usuário confirma.

## Estrutura
- `backend/` (@borracharia/api): Fastify 5 + postgres.js + node-pg-migrate (`migrations/*.sql`).
- `frontend/` (@borracharia/web): Next.js 15 PWA, mobile-first.
- `packages/shared/` (@borracharia/shared): schemas Zod e constantes.

## Comandos
`npm run dev` (sobe Postgres, migra e roda tudo) · `npm run db:seed` (cria o DONO a partir de `SEED_DONO_*`) · `npm run typecheck` · `npm test` · `npm run import:planilha -- arquivo.xlsx [--gravar]`

## Fases
1. Base (produtos, estoque, login, importação) — em andamento.
2. Vendas no balcão (preço editável com motivo). 3. Entrada por lista de compras. 4. Análises e "o que comprar?". 5. Clientes. 6. Assistente de IA.
