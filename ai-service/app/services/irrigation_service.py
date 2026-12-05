"""
Service de recommandation d'arrosage utilisant le modèle pré-entraîné `modele_arrosage.joblib`.
"""
from datetime import datetime
from pathlib import Path
from typing import Any, Optional
import os

from app.schemas.analysis import IrrigationRecommendRequest, IrrigationRecommendResponse

_MODEL_PATH = Path(
    os.getenv(
        "IRRIGATION_MODEL_PATH",
        str(Path(__file__).resolve().parents[2] / "models" / "modele_arrosage.joblib"),
    )
)

_CACHED_BUNDLE: Optional[dict[str, Any]] = None
_LOAD_ATTEMPTED = False


def _load_bundle() -> Optional[dict[str, Any]]:
    global _CACHED_BUNDLE, _LOAD_ATTEMPTED
    if _LOAD_ATTEMPTED:
        return _CACHED_BUNDLE
    _LOAD_ATTEMPTED = True
    if not _MODEL_PATH.exists():
        return None
    try:
        import joblib  # type: ignore

        loaded = joblib.load(_MODEL_PATH)
        if isinstance(loaded, dict) and "classifieur" in loaded and "regresseur" in loaded:
            _CACHED_BUNDLE = loaded
    except Exception:
        _CACHED_BUNDLE = None
    return _CACHED_BUNDLE


def is_irrigation_model_loaded() -> bool:
    return _load_bundle() is not None


def _estimate_light(hour: int) -> float:
    if 7 <= hour <= 18:
        peak = 1.0 - abs(hour - 12.5) / 6.0
        return round(max(120.0, peak * 850.0), 1)
    return 40.0


def recommend_with_model(req: IrrigationRecommendRequest) -> IrrigationRecommendResponse:
    """Calcule la décision d'arrosage avec `modele_arrosage.joblib` (avec règles de sécurité)."""
    if req.flame_detected:
        return IrrigationRecommendResponse(
            should_irrigate=True,
            recommended_seconds=60,
            confidence=0.99,
            probability=1.0,
            next_irrigation_hours=0.0,
            volume_liters=1.0,
            stress_level="Critique (Flamme)",
            model_loaded=is_irrigation_model_loaded(),
            reason="Alerte flamme détectée : ouverture d'urgence de la pompe pendant 60 secondes.",
            factors=["Flamme détectée (sécurité critique)"],
        )

    if req.is_raining:
        return IrrigationRecommendResponse(
            should_irrigate=False,
            recommended_seconds=0,
            confidence=0.96,
            probability=0.0,
            next_irrigation_hours=12.0,
            volume_liters=0.0,
            stress_level="Humide (Pluie)",
            model_loaded=is_irrigation_model_loaded(),
            reason="Pluie détectée sur la station : le modèle suspend l'arrosage automatiquement.",
            factors=["Pluie active", f"Culture : {req.crop or req.zone_name}"],
        )

    bundle = _load_bundle()
    now_hour = req.heure if req.heure is not None else datetime.now().hour
    temp = req.temperature if req.temperature is not None else 22.0
    air = req.air_humidity if req.air_humidity is not None else 60.0
    light = req.lumiere if req.lumiere is not None else _estimate_light(now_hour)
    trend = req.tendance_sol if req.tendance_sol is not None else -0.3

    # Si la zone n'a pas de sonde sol directe, on estime via la météo/seuil de la plante
    soil = req.soil_moisture if req.soil_moisture is not None else max(20.0, req.soil_min_threshold + (55.0 - temp) * 0.25)
    has_direct_soil = req.soil_moisture is not None

    if bundle is not None:
        try:
            import pandas as pd  # type: ignore

            features = bundle.get(
                "capteurs",
                ["humidite_sol", "temperature", "humidite_air", "lumiere", "heure", "tendance_sol"],
            )
            row = {
                "humidite_sol": float(soil),
                "temperature": float(temp),
                "humidite_air": float(air),
                "lumiere": float(light),
                "heure": int(now_hour),
                "tendance_sol": float(trend),
            }
            df = pd.DataFrame([{col: row.get(col, 0.0) for col in features}])

            clf = bundle["classifieur"]
            reg = bundle["regresseur"]
            prev_model = bundle.get("prevision")

            proba = float(clf.predict_proba(df)[0][1])
            raw_seconds = float(reg.predict(df)[0])
            next_h = float(prev_model.predict(df)[0]) if prev_model is not None else 12.0

            seuil_proba = float(bundle.get("seuil_proba", 0.5))
            seuil_urgence = float(bundle.get("seuil_urgence", 25))
            seuil_stress = float(bundle.get("seuil_stress", 35))
            seuil_trop_humide = float(bundle.get("seuil_trop_humide", 80))
            pompe_max = int(bundle.get("pompe_max", 60))
            duree_min_s = int(bundle.get("duree_min_s", 2))
            prevision_max_h = float(bundle.get("prevision_max_h", 96))
            debit = float(bundle.get("debit", 1.0))

            next_h = max(0.0, min(prevision_max_h, round(next_h, 1)))

            if soil >= seuil_trop_humide:
                should = False
                rec_seconds = 0
                stress_label = "Sol saturé (Trop humide)"
            elif soil <= seuil_urgence:
                should = True
                rec_seconds = max(duree_min_s, min(pompe_max, int(round(raw_seconds))))
                stress_label = "Stress hydrique urgent"
            else:
                should = proba >= seuil_proba
                rec_seconds = max(duree_min_s, min(pompe_max, int(round(raw_seconds)))) if should else 0
                stress_label = "Stress modéré" if soil <= seuil_stress else "Optimal"

            volume_l = round((rec_seconds / 60.0) * debit, 3) if should else 0.0
            factors = [
                f"Modèle ML : RandomForest (modele_arrosage.joblib) — Probabilité : {proba * 100:.1f}%",
                (
                    f"Humidité du sol mesurée : {soil:.1f}% (seuil stress {seuil_stress:.0f}%)"
                    if has_direct_soil
                    else f"Zone sans sonde sol directe (humidité estimée : {soil:.1f}%)"
                ),
                f"Température : {temp:.1f}°C · Humidité air : {air:.0f}% · Luminosité : {light:.0f} lux",
                f"Prochain arrosage estimé : dans {next_h:.1f} h",
            ]

            reason = (
                f"Le modèle IA (confiance {proba * 100:.0f}%) recommande d'ouvrir la pompe pendant {rec_seconds} secondes (~{volume_l:.2f} L). Prochain besoin estimé dans {next_h:.1f} h."
                if should
                else f"Le modèle IA ({stress_label}, probabilité {proba * 100:.0f}%) indique que l'arrosage n'est pas nécessaire. Prochain arrosage estimé dans {next_h:.1f} h."
            )

            return IrrigationRecommendResponse(
                should_irrigate=should,
                recommended_seconds=rec_seconds,
                confidence=round(proba if should else (1.0 - proba), 4),
                probability=round(proba, 4),
                next_irrigation_hours=next_h,
                volume_liters=volume_l,
                stress_level=stress_label,
                model_loaded=True,
                reason=reason,
                factors=factors,
            )
        except Exception:
            pass

    # Fallback heuristique si le fichier joblib est absent
    deficit = req.soil_min_threshold - soil
    should = has_direct_soil and deficit > 0
    seconds = int(max(10, min(120, round(12 + deficit * 2.2)))) if should else 0
    return IrrigationRecommendResponse(
        should_irrigate=should,
        recommended_seconds=seconds,
        confidence=0.82,
        probability=0.82 if should else 0.18,
        next_irrigation_hours=6.0 if should else 24.0,
        volume_liters=round(seconds / 60.0, 2),
        stress_level="Stress hydrique" if should else "Optimal",
        model_loaded=False,
        reason=(
            f"Déficit hydrique détecté ({soil:.1f}% < {req.soil_min_threshold:.0f}%) : arrosage conseillé pendant {seconds} s."
            if should
            else "Conditions satisfaisantes : arrosage non nécessaire."
        ),
        factors=[
            f"Humidité sol : {soil:.1f}% (seuil : {req.soil_min_threshold:.0f}%)",
            f"Température : {temp:.1f}°C · Humidité air : {air:.0f}%",
        ],
    )
