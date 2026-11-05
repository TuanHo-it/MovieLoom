# ─── Stage 1: Build Frontend Assets ───
FROM node:20-alpine AS builder
WORKDIR /app

# Build arguments for Vite environment variables (để trống để dùng relative path /api/* qua Nginx reverse proxy)
ARG VITE_API_BASE_URL=
ARG VITE_TMDB_API_KEY=0702790e0f073d17b492c2c38ce60e58

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_TMDB_API_KEY=$VITE_TMDB_API_KEY

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ─── Stage 2: Production Nginx Server ───
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]

