"""
Routes de l'API IA SaniAgri.
"""
from fastapi import APIRouter, UploadFile, File, HTTPException
from app.schemas.analysis import AnalysisResponse, AnalysisRequest
from app.services.analysis_service import analyze_plant_image
import os

router = APIRouter(prefix="/api/v1", tags=["Analyse"])


@router.post(
    "/analyze",
    response_model=AnalysisResponse,
    summary="Analyser une image de plante",
    description=(
        "Soumet une image de plante pour détecter d'éventuelles maladies.\n\n"
        "**Limitations en développement**: Les résultats sont simulés.\n"
        "**Taille max**: 10 MB. **Formats**: JPEG, PNG, WebP."
    ),
)
async def analyze_plant(
    file: UploadFile = File(..., description="Image de la plante (JPEG/PNG/WebP)"),
):
    # Validation du type MIME
    allowed_types = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=422,
            detail=f"Type de fichier non supporté: {file.content_type}. Utilisez JPEG, PNG ou WebP."
        )

    # Validation de la taille (10 MB max)
    MAX_SIZE = 10 * 1024 * 1024
    contents = await file.read()
    if len(contents) > MAX_SIZE:
        raise HTTPException(
            status_code=422,
            detail=f"Image trop grande ({len(contents) // 1024} KB). Maximum: 10 MB."
        )

    result = await analyze_plant_image(contents, file.filename or "image")
    return result
