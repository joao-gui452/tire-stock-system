# syntax=docker/dockerfile:1
# Build a partir da RAIZ do repositório: docker build -f frontend/Dockerfile --build-arg NEXT_PUBLIC_API_URL=... .

# ---------- compilação ----------
FROM node:22-alpine AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY packages/shared/package.json ./packages/shared/
RUN npm ci --no-audit --no-fund -w @borracharia/web -w @borracharia/shared --include-workspace-root

COPY packages/shared ./packages/shared
COPY frontend ./frontend
RUN npm run build:shared

# NEXT_PUBLIC_* fica GRAVADO no JavaScript que vai para o navegador: mudou o domínio, refaça o build.
# Não ponha segredo aqui. O .env da raiz não entra na imagem (.dockerignore); os valores vêm só daqui.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_FUSO_HORARIO
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_FUSO_HORARIO=$NEXT_PUBLIC_FUSO_HORARIO
RUN test -n "$NEXT_PUBLIC_API_URL" || { echo "Falta --build-arg NEXT_PUBLIC_API_URL" >&2; exit 1; }
RUN npm run build:frontend

# ---------- imagem final: servidor "standalone" do Next, só com o que ele usa ----------
FROM node:22-alpine AS runner
WORKDIR /app
# HOSTNAME: o Docker preenche com o id do container e o Next escutaria só naquele endereço.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0

COPY --from=build /repo/frontend/.next/standalone ./
COPY --from=build /repo/frontend/.next/static ./frontend/.next/static
COPY --from=build /repo/frontend/public ./frontend/public

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -T 4 -O /dev/null http://127.0.0.1:3000/login || exit 1

CMD ["node", "frontend/server.js"]
