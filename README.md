# 🌱 SaniAgri — Plateforme AgriTech Intelligente

> Projet de Fin d'Études (PFE) — Ingénierie Informatique  
> Plateforme IoT, IA et Irrigation Intelligente pour les agriculteurs tunisiens

---

## 📋 Table des matières

- [Vue d'ensemble](#vue-densemble)
- [Stack technologique](#stack-technologique)
- [Structure du projet](#structure-du-projet)
- [Démarrage Local (Recommandé)](#démarrage-local-recommandé)
- [Démarrage via Docker](#démarrage-via-docker)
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

| Couche | Technologie | Port Local |
|--------|------------|------------|
| Frontend | React 18 + TypeScript + Vite | 5173 |
| Backend API | ASP.NET Core 8 Web API (C#) | 5000 |
| Service IA | Python 3.11 + FastAPI | 8000 |
| Base de données | PostgreSQL 16+ (Local) | 5432 |
| Broker IoT | Eclipse Mosquitto (MQTT) | 1883 / 9001 |

---

## Structure du projet

```
SaniAgri/
├── start-local.ps1           # Démarrage de tous les services en local
├── stop-local.ps1            # Arrêt propre de tous les services locaux
├── setup-db.sql              # Script d'initialisation PostgreSQL local
├── compose.yaml              # Orchestration Docker Compose (optionnel)
├── .env.example              # Variables d'environnement (template)
├── .env                      # Variables réelles (gitignorée)
├── .gitignore
├── README.md
│
├── frontend/                 # React + TypeScript + Vite
│   ├── src/
│   ├── package.json
│   └── vite.config.ts
│
├── backend/                  # ASP.NET Core 8 Web API
│   └── SaniAgri.Api/
│       ├── Controllers/
│       ├── Models/
│       ├── Data/             # DbContext EF Core & Migrations
│       ├── Services/
│       ├── Program.cs
│       └── appsettings.Development.json
│
├── ai-service/               # Python FastAPI
│   ├── requirements.txt
│   ├── models/               # Modèles de détection des maladies
│   └── app/
│       ├── main.py
│       └── api/routes.py
│
└── mqtt/
    └── mosquitto.conf        # Configuration Mosquitto
```

---

## Démarrage Local (Recommandé)

### 1. Prérequis

- **PostgreSQL 16+** installé localement et actif sur le port `5432`
- **.NET SDK 8.0** : [Télécharger .NET 8.0](https://dotnet.microsoft.com/download/dotnet/8.0)
- **Node.js 18+** : [Télécharger Node.js](https://nodejs.org/)
- **Python 3.10+** : [Télécharger Python](https://www.python.org/)

### 2. Configuration de la base de données

Dans **pgAdmin** (ou avec `psql`) :
1. Connectez-vous avec l'utilisateur `postgres`.
2. Exécutez le script [setup-db.sql](setup-db.sql) pour créer le rôle `saniagri` et la base `saniagri`.

```powershell
# En ligne de commande (avec le mot de passe postgres) :
psql -U postgres -h localhost -f setup-db.sql
```

Les migrations Entity Framework Core s'appliquent automatiquement au lancement du backend, ou manuellement via :

```powershell
cd backend\SaniAgri.Api
dotnet ef database update
```

### 3. Lancement de tous les services

Lancez simplement le script PowerShell à la racine :

```powershell
.\start-local.ps1
```

Ce script démarre automatiquement dans des fenêtres séparées :
- 📡 **Backend** : http://localhost:5000 (Swagger: `http://localhost:5000/swagger`)
- 🤖 **AI Service** : http://localhost:8000 (Docs: `http://localhost:8000/docs`)
- 🌐 **Frontend** : http://localhost:5173

### 4. Arrêt de tous les services

Pour couper tous les processus locaux en une seule commande :

```powershell
.\stop-local.ps1
```

---

## Démarrage des services individuellement

### Backend (.NET 8)
```powershell
cd backend\SaniAgri.Api
dotnet run
```
Accès Swagger : http://localhost:5000/swagger

### AI Service (Python FastAPI)
```powershell
cd ai-service
# Activer le venv (créé automatiquement par start-local.ps1)
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
Documentation Swagger IA : http://localhost:8000/docs

### Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Interface Web : http://localhost:5173

---

## Démarrage via Docker

Si vous préférez exécuter la stack complète dans des conteneurs Docker :

```powershell
docker compose up --build
```

Pour arrêter les conteneurs :
```powershell
docker compose down
```

---

## Ports et services

```
localhost:5173  → Frontend React (Vite dev server)
localhost:5000  → Backend ASP.NET Core Web API (Swagger: /swagger)
localhost:8000  → Service IA FastAPI (Docs: /docs)
localhost:5432  → PostgreSQL local (saniagri)
localhost:1883  → MQTT standard (broker IoT)
localhost:9001  → MQTT WebSocket
```

---

## Variables d'environnement

Le fichier `.env` à la racine configure le comportement global :

| Variable | Description | Valeur locale par défaut |
|----------|-------------|--------------------------|
| `ConnectionStrings__DefaultConnection` | Chaîne de connexion PostgreSQL | `Host=localhost;Port=5432;Database=saniagri;...` |
| `JWT__Secret` | Clé secrète JWT (min. 32 chars) | `saniagri_jwt_dev_secret_key_must_be_32chars_min` |
| `VITE_API_URL` | URL du backend | `http://localhost:5000` |
| `VITE_AI_SERVICE_URL` | URL du service IA | `http://localhost:8000` |

---

## Compte Administrateur Initial

Au premier démarrage du backend, un compte administrateur est automatiquement initialisé :
- **Email** : `hayfabellazreg555@gmail.com`
- **Mot de passe** : `AdminPassword123!`

---

## Plan de sprints

| Sprint | Objectif | Statut |
|--------|----------|--------|
| **Sprint 1** | Foundation & Migration Locale + Architecture | ✅ Terminé |
| **Sprint 2** | Authentification + IoT Foundation | ⏳ En cours |
| **Sprint 3** | Dashboard Agriculteur + Monitoring | ⏳ À venir |
| **Sprint 4** | Irrigation + Météo + Notifications | ⏳ À venir |
| **Sprint 5** | IA + Assistant Agricole | ⏳ À venir |
