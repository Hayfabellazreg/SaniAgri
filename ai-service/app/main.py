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
from app.services.analysis_service import is_plant_model_loaded
from app.services.irrigation_service import is_irrigation_model_loaded
import os

app = FastAPI(
    title="SaniAgri AI Service",
    description="Service d'intelligence artificielle pour la détection des maladies des plantes et le pilotage d'arrosage.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS — autorise le backend .NET et le frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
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
    """Vérifie que le service IA et les deux modèles sont opérationnels."""
    plant_ok = is_plant_model_loaded()
    irrigation_ok = is_irrigation_model_loaded()
    return {
        "status": "ok",
        "service": "SaniAgri AI Service",
        "environment": os.getenv("AI_SERVICE_ENV", "development"),
        "model_loaded": plant_ok and irrigation_ok,
        "plant_model_loaded": plant_ok,
        "irrigation_model_loaded": irrigation_ok,
    }
