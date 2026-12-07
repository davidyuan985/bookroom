# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
ARG APT_MIRROR=deb.debian.org
ARG NPM_REGISTRY=https://registry.npmjs.org
RUN sed -i "s|deb.debian.org|${APT_MIRROR}|g; s|security.debian.org|${APT_MIRROR}|g" /etc/apt/sources.list.d/debian.sources 2>/dev/null || true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN npm config set registry "${NPM_REGISTRY}" && npm install --global pnpm@10.32.1
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
# Build the native SQLite module if a Node 24 prebuilt binary is unavailable.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY scripts/prepare-reader.mjs ./scripts/prepare-reader.mjs
RUN npm_config_registry="${NPM_REGISTRY}" pnpm install --frozen-lockfile
RUN node -e "require('sharp'); const D=require('better-sqlite3'); const d=new D(':memory:'); d.prepare('SELECT 1').get(); d.close()"
COPY . .
ARG NEXT_PUBLIC_APP_NAME=书房
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME
RUN DATABASE_URL=file:/tmp/bookroom-build.sqlite pnpm build

# On-demand migrations, offline snapshots and maintenance; never a daemon.
FROM build AS tools
RUN mkdir -p /data /database && chown node:node /data /database
USER node
ENV DATA_DIR=/data DATABASE_URL=file:/database/bookroom.sqlite NODE_OPTIONS=--max-old-space-size=224 MALLOC_ARENA_MAX=2
CMD ["pnpm", "db:migrate"]

FROM base AS runner
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress libreoffice-common fonts-wqy-microhei && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 DATA_DIR=/data DATABASE_URL=file:/database/bookroom.sqlite NODE_OPTIONS=--max-old-space-size=224 MALLOC_ARENA_MAX=2
RUN mkdir -p /data /database && chown node:node /data /database
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
RUN node -e "require('sharp'); const D=require('better-sqlite3'); const d=new D(':memory:'); d.prepare('SELECT 1').get(); d.close()"
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD curl --fail --silent --show-error --max-time 3 http://127.0.0.1:3000/healthz > /dev/null || exit 1
CMD ["node", "server.js"]
