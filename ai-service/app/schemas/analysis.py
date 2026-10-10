from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime


class AnalysisRequest(BaseModel):
    """Paramètres optionnels pour la requête d'analyse."""
    zone_id: Optional[str] = Field(None, description="Identifiant de la zone agricole")
    crop_type: Optional[str] = Field(None, description="Type de culture (ex: tomate, blé)")


class DiseaseCandidate(BaseModel):
    """Un résultat possible avec son score de confiance."""
    name: str = Field(..., description="Nom de la maladie ou état détecté")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Score de confiance (0.0 - 1.0)")
    description: Optional[str] = None


class AnalysisResponse(BaseModel):
    """Résultat d'analyse d'une image de plante."""
    prediction: str = Field(..., description="Résultat principal")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confiance principale")
    candidates: list[DiseaseCandidate] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    is_mock: bool = Field(..., description="True si la réponse est simulée (dev)")
    warning: Optional[str] = Field(None, description="Avertissement important")
    analyzed_at: datetime = Field(default_factory=datetime.utcnow)
