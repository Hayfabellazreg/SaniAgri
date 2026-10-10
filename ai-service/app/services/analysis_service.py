"""
Service d'analyse des images de plantes.

Sprint 1: Réponse simulée clairement identifiée.
Sprint 5: Remplacer mock_analyze() par real_model_analyze().
"""
from app.schemas.analysis import AnalysisResponse, DiseaseCandidate
from datetime import datetime
import os


_MODEL_LOADED = os.path.exists("/app/models/model.pt") or os.path.exists("/app/models/model.onnx")


async def analyze_plant_image(image_bytes: bytes, filename: str) -> AnalysisResponse:
    """
    Analyse une image de plante et retourne une prédiction.
    En développement sans modèle chargé, retourne une réponse simulée.
    """
    if _MODEL_LOADED:
        return await _real_model_analyze(image_bytes, filename)
    else:
        return _mock_analyze(filename)


def _mock_analyze(filename: str) -> AnalysisResponse:
    """
    Réponse simulée — clairement identifiée comme MOCK.
    À remplacer par le vrai modèle en Sprint 5.
    """
    return AnalysisResponse(
        prediction="Mildiou de la tomate (Phytophthora infestans)",
        confidence=0.87,
        candidates=[
            DiseaseCandidate(
                name="Mildiou de la tomate",
                confidence=0.87,
                description="Champignon causant des taches brunes sur les feuilles."
            ),
            DiseaseCandidate(
                name="Plante saine",
                confidence=0.09,
                description="Aucune maladie détectée."
            ),
            DiseaseCandidate(
                name="Taches foliaires",
                confidence=0.04,
                description="Taches causées par des champignons mineurs."
            ),
        ],
        recommendations=[
            "Appliquer un fongicide à base de cuivre.",
            "Améliorer la ventilation autour des plants.",
            "Éviter d'arroser le feuillage directement.",
            "Consulter un agronome pour confirmation.",
        ],
        is_mock=True,
        warning=(
            "SIMULATION: Ce résultat est généré à des fins de démonstration. "
            "Le modèle IA réel sera intégré en Sprint 5. "
            "Ne pas utiliser pour une décision agricole réelle."
        ),
        analyzed_at=datetime.utcnow(),
    )


async def _real_model_analyze(image_bytes: bytes, filename: str) -> AnalysisResponse:
    """
    Analyse réelle avec le modèle chargé (Sprint 5).
    Cette fonction sera implémentée quand le modèle sera disponible.
    """
    raise NotImplementedError("Modèle réel non encore intégré. Sprint 5.")
