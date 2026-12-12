FROM node:24-slim AS web-build

WORKDIR /build
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev --no-audit --no-fund

COPY server/ ./server/
COPY --from=web-build /build/dist ./web/dist

EXPOSE 4000
VOLUME ["/app/data"]

CMD ["node", "server/src/index.js"]
