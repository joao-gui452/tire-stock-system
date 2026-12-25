# syntax=docker/dockerfile:1
# Build a partir da RAIZ do repositório: docker build -f backend/Dockerfile .

# ---------- dependências (camada reaproveitada enquanto os package.json não mudam) ----------
FROM node:22-alpine AS manifestos
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY packages/shared/package.json ./packages/shared/

# ---------- compilação ----------
FROM manifestos AS build
RUN npm ci --no-audit --no-fund -w @borracharia/api -w @borracharia/shared --include-workspace-root
COPY packages/shared ./packages/shared
COPY backend ./backend
RUN npm run build:shared && npm run build:backend

# ---------- só as dependências de execução ----------
FROM manifestos AS deps
RUN npm ci --omit=dev --no-audit --no-fund -w @borracharia/api -w @borracharia/shared && mkdir -p backend/node_modules

# ---------- imagem final ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/backend/node_modules ./backend/node_modules
COPY --from=build /repo/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /repo/packages/shared/dist ./packages/shared/dist
COPY --from=build /repo/backend/package.json ./backend/package.json
COPY --from=build /repo/backend/dist ./backend/dist
# O passo de migration usa a mesma imagem da API: node backend/scripts/migrar.mjs up
COPY --from=build /repo/backend/scripts/migrar.mjs ./backend/scripts/migrar.mjs
COPY --from=build /repo/backend/migrations ./backend/migrations

USER node
EXPOSE 3001

# 127.0.0.1 e não localhost: no alpine, localhost pode resolver para IPv6 (::1), onde a API não escuta.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -T 4 -O /dev/null "http://127.0.0.1:${API_PORT:-3001}/health" || exit 1

CMD ["node", "backend/dist/server.js"]
