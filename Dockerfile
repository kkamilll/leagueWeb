# ---- build frontend ----
FROM node:24-alpine AS build
WORKDIR /app
COPY client/package.json client/package-lock.json ./client/
RUN npm --prefix client ci
COPY client ./client
# The browser demo code imports the shared API, so Vite needs it to resolve modules
COPY server ./server
RUN npm --prefix client run build

# ---- runtime ----
FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3001 \
    DB_PATH=/data/league.db
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${PORT}/api/health || exit 1
CMD ["node", "server/index.js"]
