from pydantic import BaseModel, ConfigDict, Field
from typing import Optional
from datetime import datetime


class AnalysisRequest(BaseModel):
    """Paramètres optionnels pour la requête d'analyse."""
    zone_id: Optional[str] = Field(None, description="Identifiant de la zone agricole")
    crop_type: Optional[str] = Field(None, description="Type de culture (ex: tomate, blé)")


class DiseaseCandidate(BaseModel):
    """Un résultat possible avec son score de confiance."""
    name: str = Field(..., description="Nom complet de la classe détectée")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Score de confiance (0.0 - 1.0)")
    description: Optional[str] = None
    plant_name: Optional[str] = None
    disease_name: Optional[str] = None
    is_healthy: bool = False


class AnalysisResponse(BaseModel):
    """Résultat détaillé d'analyse d'une image de plante."""
    model_config = ConfigDict(protected_namespaces=())
    prediction: str = Field(..., description="Résultat principal")
    plant_name: str = Field("Plante analysée", description="Espèce / plante identifiée")
    disease_name: str = Field("État inconnu", description="Maladie ou état sanitaire identifié")
    is_healthy: bool = Field(False, description="True si la plante est jugée saine")
    severity: str = Field("warning", description="Niveau de gravité : healthy | warning | critical")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confiance principale")
    candidates: list[DiseaseCandidate] = Field(default_factory=list)
    symptoms: list[str] = Field(default_factory=list)
    treatment_plan: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    model_name: str = Field("plant_cls_best.pt", description="Nom du modèle utilisé")
    is_mock: bool = Field(..., description="True si la réponse est simulée")
    warning: Optional[str] = Field(None, description="Avertissement important")
    analyzed_at: datetime = Field(default_factory=datetime.utcnow)


class IrrigationRecommendRequest(BaseModel):
    """Données de la zone et capteurs pour la décision d'arrosage IA."""
    zone_name: str = Field(..., description="Nom de la zone")
    crop: Optional[str] = Field(None, description="Culture de la zone")
    soil_moisture: Optional[float] = Field(None, description="Humidité du sol (%)")
    soil_min_threshold: float = Field(30.0, description="Seuil minimal d'humidité (%)")
    temperature: Optional[float] = Field(None, description="Température ambiante (°C)")
    air_humidity: Optional[float] = Field(None, description="Humidité de l'air (%)")
    lumiere: Optional[float] = Field(None, description="Luminosité estimée (lux)")
    heure: Optional[int] = Field(None, description="Heure locale (0-23)")
    tendance_sol: Optional[float] = Field(None, description="Variation récente de l'humidité du sol")
    is_raining: bool = Field(False, description="Pluie en cours")
    flame_detected: bool = Field(False, description="Flamme détectée")
    area_hectares: Optional[float] = Field(None, description="Superficie (ha)")


class IrrigationRecommendResponse(BaseModel):
    """Décision recommandée par le modèle IA pour l'arrosage."""
    model_config = ConfigDict(protected_namespaces=())
    should_irrigate: bool
    recommended_seconds: int
    confidence: float
    probability: Optional[float] = None
    next_irrigation_hours: Optional[float] = None
    volume_liters: Optional[float] = None
    stress_level: Optional[str] = None
    model_loaded: bool = False
    reason: str
    factors: list[str] = Field(default_factory=list)
