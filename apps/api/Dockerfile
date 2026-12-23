FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=apps/api --include-workspace-root

COPY apps/api ./apps/api
RUN npm run build --workspace=apps/api

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --omit=dev --workspace=apps/api --include-workspace-root && npm cache clean --force

COPY --from=builder /app/apps/api/dist ./apps/api/dist

USER node
EXPOSE 4000

CMD ["sh", "-c", "npm run migrate:prod --workspace=apps/api && npm run start --workspace=apps/api"]
