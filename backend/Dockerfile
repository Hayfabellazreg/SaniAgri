# ============================================================
# SaniAgri Backend — Dockerfile
# ASP.NET Core 8 Web API (multi-stage build)
# ============================================================

# Stage 1 — Build
FROM mcr.microsoft.com/dotnet/sdk:8.0@sha256:ec9c0a0dc5f60adc2065762050638dd5ed5facfc53716d4580a42d86027c8e80 AS build
WORKDIR /src

# Restore NuGet packages (layer cache)
COPY SaniAgri.Api/SaniAgri.Api.csproj SaniAgri.Api/
RUN dotnet restore SaniAgri.Api/SaniAgri.Api.csproj

# Copy source and publish
COPY . .
RUN dotnet publish SaniAgri.Api/SaniAgri.Api.csproj \
    -c Release \
    -o /app/publish \
    --no-restore

# Stage 2 — Runtime
FROM mcr.microsoft.com/dotnet/aspnet:8.0@sha256:a3cd573ac05cf88ca496e3309cb7f7c44aa16664352d1ee41eda93154f50cdbf AS runtime
WORKDIR /app

# Install curl for health check
RUN apt-get update && apt-get install -y curl --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user
RUN groupadd -r saniagri && useradd -r -g saniagri saniagri

COPY --from=build /app/publish .

RUN chown -R saniagri:saniagri /app
USER saniagri

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -f http://localhost:8080/health || exit 1

ENTRYPOINT ["dotnet", "SaniAgri.Api.dll"]
