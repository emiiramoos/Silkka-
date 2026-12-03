# Imagen oficial de Playwright: ya trae Node y Chromium con todo lo necesario para crear los PDF.
# La versión debe ser la misma que "playwright" en package-lock.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble

WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    DB_PATH=/data/silkka.db \
    TRUST_PROXY=1

COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY . .
RUN npm run build && npm prune --omit=dev && rm -rf /root/.npm

ENV NODE_ENV=production
EXPOSE 3000
CMD ["npx", "tsx", "src/server/index.ts"]
