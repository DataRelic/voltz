FROM node:24.22.1-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json LICENSE ./

FROM base AS build
RUN npm ci --no-fund --no-audit --ignore-scripts
COPY index.html vite.config.ts tsconfig.json ./
COPY src/ src/
COPY shared/ shared/
COPY server/ server/
COPY tests/ tests/
COPY scripts/ scripts/
COPY public/ public/
RUN node scripts/notices.mjs --check && npm test && npm run build

FROM base AS production
ENV NODE_ENV=production
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit \
    && npm cache clean --force \
    && mkdir -p /data && chown node:node /data
COPY --from=build /app/dist/ dist/
COPY --from=build /app/server/ server/
COPY --from=build /app/shared/ shared/
USER node
EXPOSE 8080
CMD ["node", "server/index.ts"]
