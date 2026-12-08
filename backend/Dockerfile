# NutriIndex backend — production image (Render / Railway / any Docker host)
# Build context = REPO ROOT:  docker build -f backend/Dockerfile .
# Node 20 LTS. Multi-stage keeps dev deps (and their CVEs) out of the image.
FROM node:20-alpine AS deps
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
# ci = reproducible install from the lockfile, omit dev dependencies
RUN npm ci --omit=dev

FROM node:20-alpine
# Run as non-root (defense in depth; containers are short-lived anyway)
RUN addgroup -S nutri && adduser -S nutri -G nutri
WORKDIR /app
ENV NODE_ENV=production
# Secrets are NEVER baked into the image — they arrive as runtime env vars
# (Render/Railway dashboard or a secrets manager). See backend/.env.example.
COPY --from=deps /app/node_modules ./node_modules
COPY backend/package.json backend/package-lock.json ./
# Every root-level backend module is a runtime dependency. The previous
# explicit list omitted webhook-idempotency.js, which index.js and
# database.js require, so the container crashed with MODULE_NOT_FOUND on
# boot. The wildcard keeps the image complete as modules are added.
COPY backend/*.js ./
USER nutri
EXPOSE 3001
# Liveness/readiness for orchestrators:
#   GET /api/health/live  -> 200 when process is up
#   GET /api/health/ready -> 200 when DB reachable, 503 otherwise
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/api/health/live" || exit 1
CMD ["sh", "-c", "node index.js"]
