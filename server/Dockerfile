# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
FROM node:26-bookworm-slim AS build
WORKDIR /tote
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:26-bookworm-slim
WORKDIR /tote
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# The files belong to root, so the app cannot change itself
COPY --from=build /tote ./
RUN mkdir -p .next/cache
USER node
EXPOSE 3401
CMD ["node_modules/.bin/next","start","--hostname","0.0.0.0","--port","3401"]
