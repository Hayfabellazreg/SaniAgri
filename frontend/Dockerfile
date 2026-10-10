# ============================================================
# SaniAgri Frontend — Dockerfile
# React 18 + TypeScript + Vite (dev server with hot reload)
# ============================================================
FROM node:20-alpine

# Create non-root user
RUN addgroup -S saniagri && adduser -S saniagri -G saniagri

WORKDIR /app

# Install dependencies first (layer caching)
COPY package.json package-lock.json* ./
RUN npm install

# Copy source
COPY . .

# Switch to non-root user
RUN chown -R saniagri:saniagri /app
USER saniagri

EXPOSE 5173

# Vite doit écouter sur 0.0.0.0 pour être accessible depuis Docker
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]
