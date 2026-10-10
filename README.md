# 🌱 SaniAgri — Plateforme AgriTech Intelligente

> Projet de Fin d'Études (PFE) — Ingénierie Informatique  
> Plateforme IoT, IA et Irrigation Intelligente pour les agriculteurs tunisiens

---

## 📋 Table des matières

- [Vue d'ensemble](#vue-densemble)
- [Stack technologique](#stack-technologique)
- [Structure du projet](#structure-du-projet)
- [Démarrage rapide](#démarrage-rapide)
- [Ports et services](#ports-et-services)
- [Variables d'environnement](#variables-denvironnement)
- [Commandes utiles](#commandes-utiles)
- [Plan de sprints](#plan-de-sprints)

---

## Vue d'ensemble

SaniAgri est une plateforme agricole intelligente qui aide les agriculteurs tunisiens à :

- 📡 **Monitorer** les capteurs IoT (humidité sol, température, pH) en temps réel
- 💧 **Gérer l'irrigation** manuelle et automatique
- 🔬 **Détecter les maladies** des plantes par analyse d'images (IA)
- 🤖 **Consulter un assistant** agricole alimenté par IA
- 📅 **Planifier** les tâches agricoles
- 🌤️ **Consulter la météo** locale

---

## Stack technologique

| Couche | Technologie | Port |
|--------|------------|------|
| Frontend | React 18 + TypeScript + Vite | 5173 |
| Backend API | ASP.NET Core 8 Web API (C#) | 8080 |
| Service IA | Python 3.11 + FastAPI | 8000 |
| Base de données | PostgreSQL 16 | 5432 |
| Broker IoT | Eclipse Mosquitto (MQTT) | 1883 / 9001 |

---

## Structure du projet

```
SaniAgri/
├── compose.yaml              # Orchestration Docker Compose
├── .env.example              # Variables d'environnement (template)
├── .env                      # Variables réelles (gitignorée)
├── .gitignore
├── README.md
│
├── frontend/                 # React + TypeScript + Vite
│   ├── Dockerfile
│   ├── src/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── index.css
│   ├── package.json
│   └── vite.config.ts
│
├── backend/                  # ASP.NET Core 8 Web API
│   ├── Dockerfile
│   └── SaniAgri.Api/
│       ├── Controllers/
│       ├── Models/
│       ├── Data/             # DbContext EF Core
│       ├── Program.cs
│       └── SaniAgri.Api.csproj
│
├── ai-service/               # Python FastAPI
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── models/               # Poids du modèle IA (Sprint 5)
│   └── app/
│       ├── main.py
│       ├── api/routes.py
│       ├── schemas/analysis.py
│       └── services/analysis_service.py
│
└── mqtt/
    └── mosquitto.conf        # Configuration Mosquitto
```

---

## Démarrage rapide

### Prérequis

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (avec WSL 2 sur Windows)
- Git

### Installation

```powershell
# 1. Cloner le dépôt
git clone <url-du-depot>
cd SaniAgri

# 2. Copier et configurer les variables d'environnement
cp .env.example .env
# Éditez .env avec vos vraies valeurs (mot de passe, clé JWT, etc.)

# 3. Construire et démarrer tous les services
docker compose up --build
```

### Vérification

Après le démarrage, accédez à :

| Service | URL | Description |
|---------|-----|-------------|
| Frontend | http://localhost:5173 | Interface React |
| Swagger (Backend) | http://localhost:8080/swagger | Documentation API |
| Health (Backend) | http://localhost:8080/health | Statut de santé |
| Docs (IA) | http://localhost:8000/docs | Documentation FastAPI |
| Health (IA) | http://localhost:8000/health | Statut de santé |

---

## Ports et services

```
localhost:5173  → Frontend React (Vite dev server)
localhost:8080  → Backend ASP.NET Core Web API
localhost:8000  → Service IA FastAPI
localhost:5432  → PostgreSQL (connexion depuis pgAdmin/DBeaver)
localhost:1883  → MQTT (clients IoT)
localhost:9001  → MQTT WebSocket (frontend)
```

---

## Variables d'environnement

Copiez `.env.example` en `.env` et remplissez :

| Variable | Description | Exemple |
|----------|-------------|---------|
| `POSTGRES_PASSWORD` | Mot de passe PostgreSQL | `MonMotDePasse123!` |
| `JWT__Secret` | Clé secrète JWT (min. 32 chars) | `ma_cle_secrete_longue_...` |
| `VITE_API_URL` | URL backend vue par le navigateur | `http://localhost:8080` |

> ⚠️ **Ne jamais committer le fichier `.env`** dans Git.

---

## Commandes utiles

```powershell
# Démarrer tous les services
docker compose up -d

# Voir les logs en temps réel
docker compose logs -f

# Voir les logs d'un seul service
docker compose logs -f backend
docker compose logs -f ai-service
docker compose logs -f postgres

# État des containers
docker compose ps

# Arrêter tous les services
docker compose down

# Reconstruire après modification du code
docker compose up --build

# Reconstruire un seul service
docker compose up --build backend

# Accéder à la base de données
docker compose exec postgres psql -U saniagri -d saniagri

# Lister les tables
docker compose exec postgres psql -U saniagri -d saniagri -c "\dt"

# Supprimer les volumes (RESET COMPLET des données)
docker compose down -v
```

---

## Plan de sprints

| Sprint | Objectif | Statut |
|--------|----------|--------|
| **Sprint 1** | Foundation Docker + Architecture | ✅ En cours |
| **Sprint 2** | Authentification + IoT Foundation | ⏳ À venir |
| **Sprint 3** | Dashboard Agriculteur + Monitoring | ⏳ À venir |
| **Sprint 4** | Irrigation + Météo + Notifications | ⏳ À venir |
| **Sprint 5** | IA + Assistant Agricole | ⏳ À venir |

---

## Équipe

Projet de Fin d'Études — Ingénierie Informatique  
Plateforme SaniAgri © 2025
