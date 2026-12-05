"""
Service d'analyse des images de plantes utilisant le modèle YOLO11-cls `plant_cls_best.pt`.
"""
from datetime import datetime
from pathlib import Path
from typing import Any, Optional
import io
import os
import tempfile

os.environ.setdefault("YOLO_CONFIG_DIR", os.path.join(tempfile.gettempdir(), "saniagri_yolo"))

from PIL import Image

from app.schemas.analysis import AnalysisResponse, DiseaseCandidate

_MODEL_PATH = Path(
    os.getenv(
        "PLANT_MODEL_PATH",
        str(Path(__file__).resolve().parents[2] / "models" / "plant_cls_best.pt"),
    )
)

_YOLO_MODEL: Optional[Any] = None
_LOAD_ATTEMPTED = False

_PLANT_FR: dict[str, str] = {
    "apple": "Pommier",
    "banana": "Bananier",
    "basil": "Basilic",
    "bean": "Haricot",
    "bell pepper": "Poivron",
    "pepper": "Poivron",
    "blueberry": "Myrtillier",
    "broccoli": "Brocoli",
    "cabbage": "Chou",
    "carrot": "Carotte",
    "cauliflower": "Chou-fleur",
    "celery": "Céleri",
    "cherry": "Cerisier",
    "citrus": "Agrumes",
    "coffee": "Caféier",
    "corn": "Maïs",
    "cucumber": "Concombre",
    "eggplant": "Aubergine",
    "grape": "Vigne",
    "lettuce": "Laitue",
    "mango": "Manguier",
    "olive": "Olivier",
    "onion": "Oignon",
    "orange": "Oranger",
    "peach": "Pêcher",
    "potato": "Pomme de terre",
    "rice": "Riz",
    "strawberry": "Fraisier",
    "tomato": "Tomate",
    "watermelon": "Pastèque",
    "wheat": "Blé",
}


def _load_plant_model() -> Optional[Any]:
    global _YOLO_MODEL, _LOAD_ATTEMPTED
    if _LOAD_ATTEMPTED:
        return _YOLO_MODEL
    _LOAD_ATTEMPTED = True
    if not _MODEL_PATH.exists():
        return None
    try:
        from ultralytics import YOLO  # type: ignore

        _YOLO_MODEL = YOLO(str(_MODEL_PATH))
    except Exception:
        _YOLO_MODEL = None
    return _YOLO_MODEL


def is_plant_model_loaded() -> bool:
    return _load_plant_model() is not None


def _parse_class_label(raw_label: str) -> tuple[str, str, bool]:
    cleaned = raw_label.replace("_", " ").strip()
    lower = cleaned.lower()
    is_healthy = "healthy" in lower or "sain" in lower

    plant_name = "Plante cultivée"
    disease_part = cleaned

    for en_key, fr_name in sorted(_PLANT_FR.items(), key=lambda x: -len(x[0])):
        if lower.startswith(en_key + " ") or lower == en_key:
            plant_name = fr_name
            remainder = cleaned[len(en_key):].strip(" -:")
            disease_part = remainder if remainder else ("Plante saine" if is_healthy else cleaned)
            break

    if is_healthy:
        disease_name = "Plante saine (aucune maladie détectée)"
    else:
        disease_name = disease_part[:1].upper() + disease_part[1:] if disease_part else cleaned

    return plant_name, disease_name, is_healthy


def _build_agronomic_guidance(disease_name: str, is_healthy: bool, confidence: float) -> tuple[list[str], list[str], list[str], str]:
    if is_healthy:
        return (
            ["Feuillage homogène sans lésions nécrotiques ni taches suspectes."],
            ["Aucun traitement phytosanitaire curatif nécessaire."],
            [
                "Poursuivre la surveillance hebdomadaire des parcelles.",
                "Maintenir une irrigation régulière sans excès sur le feuillage.",
                "Vérifier périodiquement le revers des feuilles après la pluie.",
            ],
            "healthy",
        )

    lower = disease_name.lower()
    severity = "critical" if confidence >= 0.45 else "warning"

    if any(k in lower for k in ["blight", "mildew", "rust", "rot", "anthracnose", "scab", "spot", "mold", "mildiou"]):
        symptoms = [
            f"Lésions caractéristiques de type fongique ({disease_name}) détectées sur le limbe foliaire.",
            "Présence possible de taches chlorotiques, nécrotiques ou de feutrage sporulé.",
        ]
        treatments = [
            "Isoler / retirer immédiatement les feuilles fortement atteintes pour limiter la propagation.",
            "Appliquer un traitement fongicide adapté (bouillie bordelaise / cuivre ou biofongicide homologué) en respectant les doses.",
            "Suspendre l'arrosage par aspersion sur le feuillage et privilégier le goutte-à-goutte au pied.",
        ]
    elif any(k in lower for k in ["bacterial", "wilt", "canker", "blight"]):
        symptoms = [
            f"Signes compatibles avec une infection bactérienne ({disease_name}).",
            "Risque de flétrissement vasculaire ou de taches huileuses/chancreuses.",
        ]
        treatments = [
            "Éliminer et détruire les organes infectés (ne pas composter).",
            "Désinfecter les outils de taille entre chaque plant (alcool ou eau de Javel diluée).",
            "Appliquer un traitement cuprique préventif sur les plants voisins.",
        ]
    elif any(k in lower for k in ["virus", "mosaic", "curl", "yellow", "greening"]):
        symptoms = [
            f"Anomalie foliaire évocatrice d'une pathologie virale ou à vecteur ({disease_name}).",
            "Décoloration en mosaïque, marbrure ou enroulement des jeunes feuilles.",
        ]
        treatments = [
            "Surveiller et contrôler les insectes vecteurs (pucerons, aleurodes, psylles).",
            "Isoler les plants présentant des symptômes sévères afin de protéger le reste de la zone.",
            "Renforcer la nutrition équilibrée (potassium / oligo-éléments) sans excès d'azote.",
        ]
    else:
        symptoms = [
            f"Anomalie végétale identifiée : {disease_name} (confiance {confidence * 100:.1f}%).",
        ]
        treatments = [
            "Inspecter la zone concernée et comparer avec les plants voisins.",
            "Éviter l'excès d'humidité foliaire et ajuster le cycle d'arrosage.",
            "Consulter un conseiller agronomique avec la fiche d'analyse avant traitement ciblé.",
        ]

    recommendations = treatments + [
        "Créer une tâche de suivi dans votre calendrier SaniAgri et recontrôler dans 48 à 72 heures."
    ]
    return symptoms, treatments, recommendations, severity


async def analyze_plant_image(image_bytes: bytes, filename: str) -> AnalysisResponse:
    """Analyse réelle d'une photo de plante via YOLO11-cls (`plant_cls_best.pt`)."""
    model = _load_plant_model()
    if model is None:
        return _mock_analyze(filename)

    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    results = model.predict(source=image, verbose=False)
    if not results or getattr(results[0], "probs", None) is None:
        return _mock_analyze(filename)

    res0 = results[0]
    probs = res0.probs
    names = res0.names or getattr(model, "names", {})

    top_indices = list(probs.top5) if hasattr(probs, "top5") else [int(probs.top1)]
    top_confs = [float(x) for x in probs.top5conf.tolist()] if hasattr(probs, "top5conf") else [float(probs.top1conf)]

    candidates: list[DiseaseCandidate] = []
    for idx, conf in zip(top_indices, top_confs):
        raw = str(names.get(int(idx), f"Classe {idx}"))
        p_name, d_name, healthy = _parse_class_label(raw)
        candidates.append(
            DiseaseCandidate(
                name=raw,
                confidence=round(conf, 4),
                description=f"{p_name} — {d_name}",
                plant_name=p_name,
                disease_name=d_name,
                is_healthy=healthy,
            )
        )

    best = candidates[0]
    plant_name = best.plant_name or "Plante analysée"
    disease_name = best.disease_name or best.name
    is_healthy = best.is_healthy
    best_conf = best.confidence

    symptoms, treatments, recommendations, severity = _build_agronomic_guidance(
        disease_name, is_healthy, best_conf
    )

    prediction_title = (
        f"{plant_name} — Sain"
        if is_healthy
        else f"{plant_name} — {disease_name}"
    )

    return AnalysisResponse(
        prediction=prediction_title,
        plant_name=plant_name,
        disease_name=disease_name,
        is_healthy=is_healthy,
        severity=severity,
        confidence=best_conf,
        candidates=candidates,
        symptoms=symptoms,
        treatment_plan=treatments,
        recommendations=recommendations,
        model_name=_MODEL_PATH.name,
        is_mock=False,
        warning=(
            "Confiance modérée : prenez une photo plus nette et rapprochée de la feuille à la lumière du jour pour confirmer."
            if best_conf < 0.55
            else None
        ),
        analyzed_at=datetime.utcnow(),
    )


def _mock_analyze(filename: str) -> AnalysisResponse:
    """Fallback uniquement si le fichier modèle .pt est introuvable."""
    return AnalysisResponse(
        prediction="Tomate — Mildiou de la tomate (Simulation)",
        plant_name="Tomate",
        disease_name="Mildiou de la tomate",
        is_healthy=False,
        severity="critical",
        confidence=0.87,
        candidates=[
            DiseaseCandidate(
                name="tomato late blight",
                confidence=0.87,
                description="Tomate — Mildiou de la tomate",
                plant_name="Tomate",
                disease_name="Mildiou de la tomate",
                is_healthy=False,
            )
        ],
        symptoms=["Taches brunes foliaires simulées."],
        treatment_plan=["Modèle plant_cls_best.pt non chargé : vérifiez ultralytics."],
        recommendations=["Installer ultralytics dans l'environnement IA pour l'inférence réelle."],
        model_name="fallback-mock",
        is_mock=True,
        warning="Modèle plant_cls_best.pt non chargé dans cet environnement.",
        analyzed_at=datetime.utcnow(),
    )
