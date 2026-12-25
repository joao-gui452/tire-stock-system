# tire-stock-system

Sistema de estoque, vendas e análises para a borracharia.

**Stack:** Fastify 5 · PostgreSQL 16 · Next.js 15 (PWA) · Zod compartilhado · npm workspaces.

```bash
cp .env.example .env     # secrets de dev já preenchidos
npm install
npm run dev              # Postgres (docker) + migrations + API :3001 + web :3000
npm run db:seed          # cria o usuário dono
```

Regras e padrões: veja [CLAUDE.md](CLAUDE.md).

Produção (VPS, backup, restauração): veja [docs/DEPLOY.md](docs/DEPLOY.md).
