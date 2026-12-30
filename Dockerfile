# Stage 1: Dependencies (with fallback toolchain for native modules: bcrypt)
FROM node:26-bookworm-slim AS deps

WORKDIR /usr/src/app

# On bookworm/glibc bcrypt has prebuilts: these are only a build fallback.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# `scripts` before the install: `postinstall` runs one of them.
COPY package*.json ./
COPY scripts ./scripts

# Install ALL dependencies, devDeps included (tsx for hot-reload)
RUN npm install

# Stage 2: Dev runner (hot-reload via `tsx watch`; the source comes from the -v volume)
FROM node:26-bookworm-slim AS dev-runner

LABEL description="Volcanic Backend Sample (dev)"
LABEL maintainer="Developers <developers@volcanicminds.com>"

WORKDIR /usr/src/app

# Reuse node_modules (with bcrypt already resolved) without dragging in the compilers
COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY . .

EXPOSE 2230

ENV HOST=0.0.0.0

# `dev` = tsx watch --env-file .env index.ts: mount the source, with the `.env` in it
CMD ["npm", "run", "dev"]
