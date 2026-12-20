# The website, built here and served by Caddy next to the backend.
FROM node:22-slim AS build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# No VITE_API_BASE_URL: the site and the backend share one address.
RUN npm run build

FROM caddy:2
COPY deploy/azure/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
