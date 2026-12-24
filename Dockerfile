# syntax=docker/dockerfile:1.7
# Nexli production image: build the static app, serve it with nginx.
#
#   docker build -t nexli .
#   docker run --rm -p 8080:8080 nexli
#
# VITE_* values are baked into the bundle at build time (like `npm run build`), so pass
# them as build args to connect Supabase. Without them the image serves demo mode.
# See docs/DOCKER.md.

ARG NODE_VERSION=22

# ----------------------------------------------------------------------------- deps
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------------------------------------------------------------------------- build
FROM deps AS build
WORKDIR /app
COPY . .
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ARG APP_COMMIT="unknown"
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY} \
    APP_COMMIT=${APP_COMMIT}
RUN npm run build

# -------------------------------------------------------------------------- runtime
FROM nginx:1.31-alpine AS runtime

LABEL org.opencontainers.image.title="Nexli" \
      org.opencontainers.image.description="Shopping lists for the things you actually collect" \
      org.opencontainers.image.source="https://nexli-lists.netlify.app/" \
      org.opencontainers.image.licenses="MIT"

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1

# The official image's entrypoint runs nginx in the foreground; see docker/nginx.conf
# for the port, SPA fallback and cache/security headers.
CMD ["nginx", "-g", "daemon off;"]
