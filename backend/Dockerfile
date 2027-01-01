FROM node:22.13.0-bookworm-slim AS base
WORKDIR /app

FROM base AS deps
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM deps AS build
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build

FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM base AS encoder
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
USER node
ENTRYPOINT ["node", "dist/workers/encoder/main.js"]

# runtime must stay the last stage; it is the default build target.
FROM base AS runtime
ENV NODE_ENV=production
LABEL org.opencontainers.image.source="https://github.com/eQOURSE/yogawithrenutayal" \
      org.opencontainers.image.title="yoga-backend"
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
ENTRYPOINT ["node"]
CMD ["dist/main.api.js"]
