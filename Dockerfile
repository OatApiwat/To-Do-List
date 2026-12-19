# syntax=docker/dockerfile:1
# Project Gantt (ToDoList) — production image.
#   build target : full npm deps + compiled output (also used by the one-shot "migrate" service)
#   runner target: slim production image (prod deps only, runs the API which also serves client/dist)
#
# Corporate networks do SSL inspection, so apk/npm/https calls inside containers get rejected with
# "self-signed certificate in chain". docker/certs/corporate-ca-bundle.crt is appended to the system
# trust store and exposed to Node via NODE_EXTRA_CA_CERTS. Harmless on networks without inspection.
# Re-export the bundle when the corporate root/intermediate CA rotates:
#   Get-ChildItem Cert:\LocalMachine\Root | Where-Object { $_.Subject -match '<pattern>' } | ... > corporate-ca-bundle.crt

# ---------- deps: npm ci for the whole workspace (server postinstall runs "prisma generate") ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY docker/certs/corporate-ca-bundle.crt /usr/local/share/ca-certificates/corporate-ca-bundle.crt
RUN cat /usr/local/share/ca-certificates/corporate-ca-bundle.crt >> /etc/ssl/certs/ca-certificates.crt \
    && apk add --no-cache openssl
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/corporate-ca-bundle.crt
COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY server/prisma ./server/prisma/
RUN npm ci --no-audit --no-fund

# ---------- build: compile server (tsc) and client (vite) ----------
FROM deps AS build
COPY client ./client
COPY server ./server
RUN npm run build

# ---------- prod-deps: same tree without devDependencies ----------
FROM deps AS prod-deps
RUN npm prune --omit=dev --ignore-scripts

# ---------- runner: small production image ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    UPLOAD_DIR=/app/data/uploads \
    NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/corporate-ca-bundle.crt
COPY docker/certs/corporate-ca-bundle.crt /usr/local/share/ca-certificates/corporate-ca-bundle.crt
RUN cat /usr/local/share/ca-certificates/corporate-ca-bundle.crt >> /etc/ssl/certs/ca-certificates.crt \
    && apk add --no-cache openssl \
    && mkdir -p /app/data/uploads \
    && chown -R node:node /app/data
COPY --from=prod-deps --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/client/package.json ./client/
COPY --from=prod-deps --chown=node:node /app/server/package.json ./server/
COPY --from=build --chown=node:node /app/client/dist ./client/dist
COPY --from=build --chown=node:node /app/server/dist ./server/dist
COPY --from=build --chown=node:node /app/server/prisma ./server/prisma
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server/dist/index.js"]
