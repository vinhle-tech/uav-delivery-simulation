FROM node:24-bookworm-slim AS core
WORKDIR /build/packages/simulation-core
COPY packages/simulation-core/package*.json ./
RUN npm ci
COPY packages/simulation-core/ ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app/apps/server
COPY apps/server/package*.json ./
RUN npm ci --omit=dev
COPY apps/server/src/ ./src/
COPY --from=core /build/packages/simulation-core/package.json /app/packages/simulation-core/package.json
COPY --from=core /build/packages/simulation-core/dist/src/ /app/packages/simulation-core/dist/src/
ENV NODE_ENV=production
USER node
CMD ["node", "src/server.js"]
