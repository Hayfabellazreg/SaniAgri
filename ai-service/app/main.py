"""
SaniAgri AI Service
Service de détection des maladies des plantes par analyse d'images.

Sprint 1: Service de base avec endpoints de santé et stub de détection.
Sprint 5: Intégration du vrai modèle PyTorch/TensorFlow.
"""
from fastapi import FastAPI
from fastapi.responses import RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from app.api import routes
import os

app = FastAPI(
    title="SaniAgri AI Service",
    description=(
        "Service d'intelligence artificielle pour la détection des maladies des plantes.\n\n"
        "**Note**: En mode développement, les réponses sont simulées et clairement identifiées comme telles."
    ),
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS — autorise le backend .NET et le frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5000", "http://localhost:8080", "http://localhost:5173", "http://backend:8080"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routes
app.include_router(routes.router)


@app.get("/", include_in_schema=False)
async def root():
    """Redirection vers la documentation Swagger interactive."""
    return RedirectResponse(url="/docs")


@app.get("/health", tags=["Santé"])
async def health_check():
    """Vérifie que le service IA est opérationnel."""
    return {
        "status": "ok",
        "service": "SaniAgri AI Service",
        "environment": os.getenv("AI_SERVICE_ENV", "development"),
        "model_loaded": False,  # True quand le vrai modèle sera chargé (Sprint 5)
    }
