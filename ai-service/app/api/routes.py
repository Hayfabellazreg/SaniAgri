"""
Routes de l'API IA SaniAgri.
"""
from fastapi import APIRouter, UploadFile, File, HTTPException
from app.schemas.analysis import (
    AnalysisResponse,
    IrrigationRecommendRequest,
    IrrigationRecommendResponse,
)
from app.services.analysis_service import analyze_plant_image
from app.services.irrigation_service import recommend_with_model

router = APIRouter(prefix="/api/v1", tags=["Analyse & IA"])


@router.post(
    "/analyze",
    response_model=AnalysisResponse,
    summary="Analyser une image de plante avec plant_cls_best.pt",
)
async def analyze_plant(
    file: UploadFile = File(..., description="Image de la plante (JPEG/PNG/WebP)"),
):
    allowed_types = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=422,
            detail=f"Type de fichier non supporté: {file.content_type}. Utilisez JPEG, PNG ou WebP.",
        )

    max_size = 10 * 1024 * 1024
    contents = await file.read()
    if len(contents) > max_size:
        raise HTTPException(
            status_code=422,
            detail=f"Image trop grande ({len(contents) // 1024} KB). Maximum: 10 MB.",
        )

    return await analyze_plant_image(contents, file.filename or "image")


@router.post(
    "/irrigation/recommend",
    response_model=IrrigationRecommendResponse,
    summary="Décision IA pour l'arrosage via modele_arrosage.joblib",
)
async def recommend_irrigation(req: IrrigationRecommendRequest):
    return recommend_with_model(req)
