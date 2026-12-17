# syntax=docker/dockerfile:1

# =============================================================================
# Stage 1: Builder — compile @dbl-scada/contracts, @dbl-scada/api, @dbl-scada/web
# =============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

RUN npm install -g pnpm@9.15.4

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile --ignore-scripts

COPY packages/contracts ./packages/contracts
COPY apps/api ./apps/api
COPY apps/web ./apps/web

RUN pnpm --filter @dbl-scada/contracts build \
  && pnpm --filter @dbl-scada/api build \
  && pnpm --filter @dbl-scada/web build

# =============================================================================
# Stage 2: Production dependencies only (strips devDependencies & web-only pkgs)
# =============================================================================
FROM node:20-alpine AS prod-deps

WORKDIR /app

RUN npm install -g pnpm@9.15.4

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN pnpm --filter @dbl-scada/api... install --prod --frozen-lockfile --ignore-scripts

# =============================================================================
# Stage 3: Minimal hardened non-root runtime
# =============================================================================
FROM node:20-alpine AS runtime

WORKDIR /app

# Create writable runtime directories (and read-only cert mountpoint) for non-root user before switching to node
RUN mkdir -p /var/lib/dbl-scada/spool /var/lib/dbl-scada/exports /app/apps/api/temp_exports /etc/scada/certs \
  && chown -R node:node /var/lib/dbl-scada /app \
  && chmod 755 /etc/scada/certs

# Copy production dependencies only (zero devDependencies)
COPY --from=prod-deps --chown=node:node /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/packages/contracts/package.json ./packages/contracts/
COPY --from=prod-deps --chown=node:node /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --from=prod-deps --chown=node:node /app/apps/api/package.json ./apps/api/
COPY --from=prod-deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules

# Copy compiled artifacts only (no TS sources, no Vite/tsc tooling)
COPY --from=builder --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/web/dist ./apps/web/dist

# Strip package managers/build tools from runtime image to minimize attack surface
RUN rm -rf \
  /usr/local/lib/node_modules/npm \
  /usr/local/bin/npm \
  /usr/local/bin/npx \
  /usr/local/lib/node_modules/corepack \
  /usr/local/bin/corepack

ENV NODE_ENV=production \
    SERVE_STATIC_WEB=true \
    WEB_DIST_DIR=/app/apps/web/dist \
    PORT=3001 \
    HOST=0.0.0.0 \
    SPOOL_DIR=/var/lib/dbl-scada/spool \
    EXPORT_TEMP_DIR=/var/lib/dbl-scada/exports

EXPOSE 3001

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["node", "/app/apps/api/dist/index.js"]
