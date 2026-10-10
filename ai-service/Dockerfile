# ============================================================
# SaniAgri AI Service — Dockerfile
# Python 3.11 + FastAPI
# ============================================================
FROM python:3.11-slim

# Install curl for health check
RUN apt-get update && apt-get install -y curl --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user
RUN groupadd -r saniagri && useradd -r -g saniagri saniagri

WORKDIR /app

# Install Python dependencies (layer cache)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY app/ ./app/

# Create models directory (will be mounted as volume)
RUN mkdir -p /app/models && chown -R saniagri:saniagri /app

USER saniagri

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -f http://localhost:8000/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
