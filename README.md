# Borracharia: estoque, vendas e análises

Sistema web para uma borracharia de loja única, feito para substituir a planilha de estoque. Registra vendas no balcão pelo celular, dá entrada em mercadoria pelo XML da nota fiscal, mostra margem e giro e sugere o que comprar.

![Node.js 22](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Fastify 5](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

![Protótipo da revisão de nota fiscal, com itens casados com o cadastro, custo unitário e estoque antes e depois](docs/mockups/nota-fiscal-revisao.png)

*Protótipo da tela de revisão de nota fiscal, com dados fictícios. A tela final pode ser diferente.*

[Por que existe](#por-que-existe) · [Funcionalidades](#funcionalidades) · [Decisões de projeto](#decisões-de-projeto) · [Arquitetura](#arquitetura) · [Documentação](#documentação)

## Por que existe

A loja controlava pneus, baterias, óleos e câmaras de ar em uma planilha, com fórmulas quebradas (`#N/A`), nomes repetidos e saldos negativos. O sistema impede esses erros na origem: o produto é escolhido de uma lista, o nome é único, o saldo é calculado pelo banco e cada alteração guarda quem fez, quando e por quê.

## Funcionalidades

- **Vendas no balcão:** tela pensada para o celular, com preço editável e cliente opcional. Desconto exige motivo, e cancelar uma venda devolve os itens ao estoque sem apagar o registro.
- **Produtos:** categorias com características próprias (aro, largura, amperagem, viscosidade), edição em tabela, lista de cadastros incompletos e junção de produtos repetidos, que pode ser desfeita.
- **Entrada por lista:** cole um texto como `4x 1757013, 2x bateria 60A`; o sistema encontra os produtos e mostra uma prévia antes de gravar.
- **Entrada por nota fiscal:** envie o XML da NF-e, revise os itens, o custo e o rateio do frete e confirme. O código usado pelo fornecedor fica associado ao produto para as próximas notas.
- **O que comprar:** sugestão por urgência, com base no ritmo de vendas de 30, 60 e 90 dias, no prazo do fornecedor e no saldo. Cada sugestão mostra o motivo.
- **Análises:** faturamento, lucro, margem, giro, dinheiro parado e descontos.
- **Clientes:** cadastro, histórico de compras e quem deixou de comprar.
- **Assistente de IA (opcional):** responde perguntas sobre a loja, lê listas em texto ou foto e propõe ações, que só valem depois de confirmadas.
- **Aplicativo instalável (PWA):** funciona no celular e no computador, com modo escuro. Precisa de conexão para consultar e gravar dados.

### Permissões

| Ação | Dono | Funcionário |
|---|:---:|:---:|
| Vender e consultar produtos | Sim | Sim |
| Cadastrar clientes | Sim | Sim |
| Lançar movimentos e entrada por lista | Sim | Sim, sem ver nem informar custo |
| Ver custo, margem e lucro | Sim | Não |
| Cadastrar e editar produtos, categorias e fornecedores | Sim | Não |
| Cancelar vendas | Sim | Não |
| Entrada por nota fiscal, análises e sugestão de compra | Sim | Não |

O custo é retirado da resposta da API, e não apenas escondido na tela.

## Decisões de projeto

- **O estoque é um livro-razão imutável.** Um trigger no PostgreSQL bloqueia `UPDATE` e `DELETE` em `movimento_estoque`. Corrigir um erro é lançar um ajuste com motivo, e o saldo sempre vem da view `saldo_estoque`.
- **Alterar dados da loja exige motivo.** Movimentos, edições de cadastro e descontos pedem uma justificativa de pelo menos 3 caracteres.
- **A venda congela preço e custo.** Mudar o cadastro depois não altera a margem de uma venda já registrada.
- **A IA nunca grava direto.** Ela cria uma proposta; a confirmação passa pelos mesmos serviços das rotas, com as permissões de quem confirmou. Há um teto de gasto diário.
- **Um contrato só.** API e site usam os mesmos schemas Zod, em `packages/shared`.
- **Sessões protegidas.** O refresh token só vale uma vez, e reutilizá-lo encerra todas as sessões do usuário. O login tem limite de tentativas por IP e por conta.

## Arquitetura

```mermaid
flowchart LR
    web["Site PWA<br/>Next.js 15"] -->|"HTTP /api/v1"| api["API<br/>Fastify 5"]
    api --> db[("PostgreSQL 16")]
    api -.->|opcional| ia["API da Anthropic"]
    shared["@borracharia/shared<br/>schemas Zod e tipos"] --- web
    shared --- api
```

| Camada | Tecnologias |
|---|---|
| Site | Next.js 15, React 18, Tailwind CSS, TanStack Query, Zustand, React Hook Form |
| API | Fastify 5, Zod, postgres.js, pino, JWT |
| Banco | PostgreSQL 16, migrations em SQL com node-pg-migrate |
| Testes | Vitest |
| Produção | Docker Compose, Traefik, Cloudflare Tunnel |

```text
backend/           API, regras de negócio, importadores e migrations
frontend/          site em Next.js
packages/shared/   schemas Zod, tipos e regras usados pelos dois lados
scripts/ops/       deploy, backup, restauração e troca de senha
docs/              guias e decisões de cada módulo
```

## Situação do projeto

Base, vendas, entrada de mercadoria, análises, clientes e assistente de IA estão implementados. Formas de pagamento, relatórios exportáveis e uso offline ficaram para depois. Venda fiado está fora do escopo por decisão do negócio. O histórico está em [docs/FASES.md](docs/FASES.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Plano](docs/PLANO.md) | Problema original e escopo |
| [Categorias](docs/CATEGORIAS.md) | Categorias dinâmicas e atributos de produto |
| [Características](docs/CARACTERISTICAS.md) | O que cada tipo de produto registra |
| [Nota fiscal](docs/NOTA-FISCAL.md) | Estudo sobre a entrada por NF-e |
| [Análises](docs/ANALISES.md) | Fórmulas de demanda, margem, giro e compra |
| [Assistente](docs/ASSISTENTE.md) | Rotas, modelos, limites e custos da IA |
| [Deploy](docs/DEPLOY.md) | Publicação, backup e restauração |
| [CLAUDE.md](CLAUDE.md) | Regras de código e de negócio |

## Licença

Este repositório ainda não tem uma licença de código aberto. O código está público para consulta, e os direitos permanecem com o autor.
