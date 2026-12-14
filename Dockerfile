# syntax=docker/dockerfile:1

# ---------- Build stage ----------
FROM node:20-alpine AS builder

ARG VITE_BASE=/
ENV VITE_BASE=${VITE_BASE}

WORKDIR /app

# Cache dependencies first
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# ---------- Runtime stage ----------
FROM node:20-alpine AS runtime

WORKDIR /app

# Install nginx for static serving
RUN apk add --no-cache nginx

# Merge built assets + public data files into the nginx root
COPY --from=builder /app/dist /app/public
COPY --from=builder /app/public/logo.png /app/public/logo.png
COPY --from=builder /app/public/favicon.png /app/public/favicon.png
COPY --from=builder /app/public/og-image.png /app/public/og-image.png
COPY --from=builder /app/public/.nojekyll /app/public/.nojekyll
COPY --from=builder /app/public/CNAME /app/public/CNAME

# Copy node_modules + scripts so the update script can run
COPY package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY scripts ./scripts

# Historical daily snapshots power the "trending since / days on trend"
# display. Without them a Docker deployment would start counting tenure
# from container-start instead of the full tracked history.
COPY --from=builder /app/.data /app/.data

# nginx serves from /app/public (so ./data/trending.json and ./logo.png resolve)
RUN rm -f /etc/nginx/http.d/default.conf
COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 80

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]