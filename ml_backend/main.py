import io
import json
import math
import os
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field
import pandas as pd
from dotenv import load_dotenv
from fastapi import Body, Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from supabase import Client, create_client


# Load secrets from the ignored repository-root .env file.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")

HISTORY_FILE = PROJECT_ROOT / "ML_Final_Package" / "dataset" / "history.csv"
MODEL_FILE = (
    PROJECT_ROOT / "ML_Final_Package" / "model"
    / "waterborne_risk_model_bundle.joblib"
)
INFERENCE_SCRIPT = (
    PROJECT_ROOT / "ML_Final_Package" / "inference"
    / "infer_waterborne_risk.py"
)

WEEKLY_COLUMNS = [
    "village_id", "week_start", "week_of_year", "population",
    "latitude", "longitude", "water_source_id", "water_source_type",
    "rainfall_mm", "temperature_c", "humidity_percent", "flood_flag",
    "sanitation_coverage_percent", "water_supply_interruption_days",
    "stagnant_water_sites", "turbidity_ntu", "e_coli_cfu_100ml",
    "residual_chlorine_mg_l", "ph", "tds_mg_l",
    "diarrhoea_cases_reported", "fever_cases_reported",
]

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "").strip()
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
SUPABASE_CONFIG_VALUES = (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY)
SUPABASE_ENABLED = all(SUPABASE_CONFIG_VALUES)
SUPABASE_PARTIALLY_CONFIGURED = any(SUPABASE_CONFIG_VALUES)

_admin_client: Client | None = None
_auth_client: Client | None = None


def get_supabase_clients() -> tuple[Client, Client]:
    global _admin_client, _auth_client

    if not SUPABASE_ENABLED:
        raise HTTPException(
            status_code=503,
            detail=(
                "Supabase backend is not fully configured. Set SUPABASE_URL, "
                "SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in the root .env file."
            ),
        )

    if _admin_client is None:
        _admin_client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    if _auth_client is None:
        _auth_client = create_client(SUPABASE_URL, SUPABASE_ANON_KEY)

    return _auth_client, _admin_client


def get_authenticated_profile(
    authorization: str | None = Header(default=None),
) -> dict[str, Any] | None:
    if not SUPABASE_ENABLED:
        if SUPABASE_PARTIALLY_CONFIGURED:
            raise HTTPException(
                status_code=503,
                detail="Supabase environment variables are incomplete.",
            )
        # Local inference-only mode is retained until Supabase is configured.
        return None

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="A Supabase Bearer token is required.")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="The Supabase access token is empty.")

    try:
        auth_client, admin_client = get_supabase_clients()
        auth_result = auth_client.auth.get_user(token)
        auth_user = getattr(auth_result, "user", None)
        if auth_user is None:
            auth_data = getattr(auth_result, "data", None)
            auth_user = getattr(auth_data, "user", None)
        if auth_user is None or not getattr(auth_user, "id", None):
            raise HTTPException(status_code=401, detail="The Supabase session is invalid.")

        profile_result = (
            admin_client.table("profiles")
            .select("id, role, is_active, district_scopes")
            .eq("id", auth_user.id)
            .limit(1)
            .execute()
        )
        profiles = profile_result.data or []
        if not profiles:
            raise HTTPException(status_code=403, detail="No application profile exists for this account.")

        profile = profiles[0]
        if profile.get("is_active") is not True:
            raise HTTPException(status_code=403, detail="This account is inactive.")

        if profile.get("role") not in ("Administrator", "Health Officer", "Field Worker"):
            raise HTTPException(status_code=403, detail="This account has an invalid application role.")

        return profile

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Could not verify the Supabase session. Please sign in again.",
        )



class WeeklyManualEntry(BaseModel):
    week_start: date
    village_id: str = Field(min_length=1, max_length=32)
    rainfall_mm: float | None = Field(default=None, ge=0, le=1000)
    temperature_c: float | None = Field(default=None, ge=5, le=50)
    humidity_percent: float | None = Field(default=None, ge=0, le=100)
    flood_flag: int = Field(ge=0, le=1)
    sanitation_coverage_percent: float | None = Field(default=None, ge=0, le=100)
    water_supply_interruption_days: float | None = Field(default=None, ge=0, le=7)
    stagnant_water_sites: int | None = Field(default=None, ge=0, le=10000)
    turbidity_ntu: float | None = Field(default=None, ge=0, le=10000)
    e_coli_cfu_100ml: float | None = Field(default=None, ge=0)
    residual_chlorine_mg_l: float | None = Field(default=None, ge=0, le=20)
    ph: float | None = Field(default=None, ge=0, le=14)
    tds_mg_l: float | None = Field(default=None, ge=0, le=100000)
    diarrhoea_cases_reported: int | None = Field(default=None, ge=0)
    fever_cases_reported: int | None = Field(default=None, ge=0)


def get_supported_villages(admin: Client) -> list[dict[str, Any]]:
    supported_ids = set(pd.read_csv(HISTORY_FILE, usecols=["village_id"])["village_id"].astype(str).unique())
    result = (
        admin.table("villages")
        .select("id, village_id, village_name, district, latitude, longitude, population, water_source_type, water_source_id, is_synthetic, data_scope")
        .in_("village_id", sorted(supported_ids))
        .order("village_id")
        .execute()
    )
    rows = result.data or []
    if {row["village_id"] for row in rows} != supported_ids:
        raise HTTPException(status_code=409, detail="The 60 model-supported villages are not fully registered in Supabase. Apply and verify the weekly migration first.")
    return rows


def get_or_create_weekly_draft(admin: Client, week_start: date, user_id: str) -> dict[str, Any]:
    existing = (
        admin.table("weekly_batches")
        .select("id, week_start, expected_villages, status, created_by, data_scope")
        .eq("week_start", week_start.isoformat())
        .eq("data_scope", "Synthetic sandbox")
        .limit(1).execute().data or []
    )
    if existing:
        if existing[0]["status"] != "draft":
            raise HTTPException(status_code=409, detail=f"The batch for {week_start.isoformat()} is {existing[0]['status']} and cannot accept more manual entries.")
        return existing[0]
    try:
        created = admin.table("weekly_batches").insert({
            "week_start": week_start.isoformat(), "expected_villages": 60,
            "status": "draft", "created_by": user_id,
            "is_synthetic": True, "data_scope": "Synthetic sandbox",
        }).execute()
        return created.data[0]
    except Exception:
        existing = (
            admin.table("weekly_batches")
            .select("id, week_start, expected_villages, status, created_by, data_scope")
            .eq("week_start", week_start.isoformat())
            .eq("data_scope", "Synthetic sandbox")
            .limit(1).execute().data or []
        )
        if existing and existing[0]["status"] == "draft":
            return existing[0]
        raise



def clean_scalar(value: Any) -> Any:
    if pd.isna(value):
        return None
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def validate_weekly_csv(frame: pd.DataFrame) -> tuple[str, list[str]]:
    missing = sorted(set(WEEKLY_COLUMNS) - set(frame.columns))
    extra = sorted(set(frame.columns) - set(WEEKLY_COLUMNS))
    if missing or extra:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "The CSV must contain exactly the 22 weekly inference columns.",
                "missing_columns": missing,
                "unexpected_columns": extra,
            },
        )

    if frame.empty:
        raise HTTPException(status_code=400, detail="The uploaded CSV contains no rows.")

    frame = frame.copy()
    frame["village_id"] = frame["village_id"].astype(str).str.strip()
    if frame["village_id"].duplicated().any():
        duplicates = frame.loc[frame["village_id"].duplicated(), "village_id"].tolist()
        raise HTTPException(
            status_code=422,
            detail=f"Duplicate village IDs were found: {duplicates[:10]}",
        )

    if len(frame) != 60:
        raise HTTPException(
            status_code=422,
            detail=f"The current model requires exactly 60 village rows; received {len(frame)}.",
        )

    week_values = pd.to_datetime(frame["week_start"], errors="coerce")
    if week_values.isna().any():
        raise HTTPException(status_code=422, detail="Every row must have a valid week_start date.")

    unique_weeks = week_values.dt.date.unique()
    if len(unique_weeks) != 1:
        raise HTTPException(status_code=422, detail="Upload exactly one week per batch.")

    week_start = unique_weeks[0].isoformat()
    iso_weeks = week_values.dt.isocalendar().week.astype(int)
    supplied_weeks = pd.to_numeric(frame["week_of_year"], errors="coerce")
    if supplied_weeks.isna().any() or not (supplied_weeks.astype(int) == iso_weeks).all():
        raise HTTPException(
            status_code=422,
            detail="week_of_year must match the ISO week number derived from week_start.",
        )

    history_ids = set(
        pd.read_csv(HISTORY_FILE, usecols=["village_id"])["village_id"].astype(str).unique()
    )
    uploaded_ids = set(frame["village_id"])
    if uploaded_ids != history_ids:
        missing_ids = sorted(history_ids - uploaded_ids)
        unexpected_ids = sorted(uploaded_ids - history_ids)
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Village IDs must exactly match the 60 villages supported by the current model.",
                "missing_village_ids": missing_ids[:15],
                "unexpected_village_ids": unexpected_ids[:15],
            },
        )

    frame["week_start"] = week_values.dt.date.astype(str)
    frame["week_of_year"] = iso_weeks
    return week_start, frame.to_dict(orient="records")


def validate_user_district_access(profile: dict[str, Any], districts: set[str]) -> None:
    if profile.get("role") == "Administrator":
        return

    allowed = set(profile.get("district_scopes") or [])
    if "ALL" in allowed:
        return

    missing = sorted(districts - allowed)
    if missing:
        raise HTTPException(
            status_code=403,
            detail=(
                "This upload includes districts outside your assigned scope: "
                + ", ".join(missing)
                + ". A user with access to all five model districts must submit this complete CSV batch."
            ),
        )


def persist_weekly_results(
    profile: dict[str, Any],
    week_start: str,
    input_rows: list[dict[str, Any]],
    predictions: list[dict[str, Any]],
    explanations: list[dict[str, Any]],
    metadata: dict[str, Any],
) -> str:
    _, admin = get_supabase_clients()
    user_id = profile["id"]

    village_ids = [str(row["village_id"]) for row in input_rows]
    village_result = (
        admin.table("villages")
        .select(
            "id, village_id, village_name, district, latitude, longitude, population, "
            "water_source_type, water_source_id, is_synthetic, data_scope"
        )
        .in_("village_id", village_ids)
        .execute()
    )
    village_rows = village_result.data or []
    villages = {row["village_id"]: row for row in village_rows}

    if set(villages) != set(village_ids):
        raise HTTPException(
            status_code=409,
            detail="The Supabase villages table is not seeded with the exact 60 model villages. Apply and verify the weekly migration first.",
        )

    districts = {row["district"] for row in village_rows}
    validate_user_district_access(profile, districts)

    for row in input_rows:
        village = villages[str(row["village_id"])]
        if village.get("data_scope") != "Synthetic sandbox" or village.get("is_synthetic") is not True:
            raise HTTPException(status_code=409, detail="The current model batch only supports the seeded Synthetic sandbox villages.")

        metadata_checks = {
            "population": int(village["population"]),
            "latitude": float(village["latitude"]),
            "longitude": float(village["longitude"]),
        }
        for field, expected in metadata_checks.items():
            actual = pd.to_numeric(row.get(field), errors="coerce")
            if pd.isna(actual) or not math.isclose(float(actual), expected, rel_tol=0, abs_tol=0.00001):
                raise HTTPException(
                    status_code=422,
                    detail=f"{field} for {row['village_id']} does not match the registered village metadata.",
                )

        for field in ("water_source_id", "water_source_type"):
            if str(row.get(field, "")).strip() != str(village.get(field, "")).strip():
                raise HTTPException(
                    status_code=422,
                    detail=f"{field} for {row['village_id']} does not match the registered village metadata.",
                )

    existing = (
        admin.table("weekly_batches")
        .select("id, status")
        .eq("week_start", week_start)
        .eq("data_scope", "Synthetic sandbox")
        .limit(1)
        .execute()
        .data
        or []
    )
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"A Synthetic sandbox batch already exists for {week_start} (status: {existing[0]['status']}). Do not overwrite an existing batch.",
        )

    batch_id: str | None = None
    try:
        batch_result = (
            admin.table("weekly_batches")
            .insert({
                "week_start": week_start,
                "expected_villages": 60,
                "status": "draft",
                "created_by": user_id,
                "is_synthetic": True,
                "data_scope": "Synthetic sandbox",
            })
            .execute()
        )
        batch_id = batch_result.data[0]["id"]

        observation_payload = []
        for row in input_rows:
            village = villages[str(row["village_id"])]
            observation_payload.append({
                "batch_id": batch_id,
                "village_uuid": village["id"],
                "village_id": village["village_id"],
                "district": village["district"],
                "week_start": week_start,
                "week_of_year": int(row["week_of_year"]),
                "population": int(village["population"]),
                "latitude": float(village["latitude"]),
                "longitude": float(village["longitude"]),
                "water_source_id": village["water_source_id"],
                "water_source_type": village["water_source_type"],
                "rainfall_mm": clean_scalar(row.get("rainfall_mm")),
                "temperature_c": clean_scalar(row.get("temperature_c")),
                "humidity_percent": clean_scalar(row.get("humidity_percent")),
                "flood_flag": int(row["flood_flag"]),
                "sanitation_coverage_percent": clean_scalar(row.get("sanitation_coverage_percent")),
                "water_supply_interruption_days": clean_scalar(row.get("water_supply_interruption_days")),
                "stagnant_water_sites": clean_scalar(row.get("stagnant_water_sites")),
                "turbidity_ntu": clean_scalar(row.get("turbidity_ntu")),
                "e_coli_cfu_100ml": clean_scalar(row.get("e_coli_cfu_100ml")),
                "residual_chlorine_mg_l": clean_scalar(row.get("residual_chlorine_mg_l")),
                "ph": clean_scalar(row.get("ph")),
                "tds_mg_l": clean_scalar(row.get("tds_mg_l")),
                "diarrhoea_cases_reported": clean_scalar(row.get("diarrhoea_cases_reported")),
                "fever_cases_reported": clean_scalar(row.get("fever_cases_reported")),
                "submission_source": "csv",
                "submitted_by": user_id,
                "is_synthetic": True,
                "data_scope": "Synthetic sandbox",
            })

        observation_result = (
            admin.table("weekly_observations")
            .insert(observation_payload)
            .execute()
        )
        observations = observation_result.data or []
        observation_by_village = {row["village_id"]: row for row in observations}
        if len(observation_by_village) != 60:
            raise RuntimeError("Supabase did not return all 60 saved weekly observations.")

        admin.table("weekly_batches").update({"status": "processing"}).eq("id", batch_id).execute()

        prediction_payload = []
        prediction_by_village = {row["village_id"]: row for row in predictions}
        for village_id in village_ids:
            pred = prediction_by_village[village_id]
            obs = observation_by_village[village_id]
            prediction_payload.append({
                "batch_id": batch_id,
                "weekly_observation_id": obs["id"],
                "village_uuid": villages[village_id]["id"],
                "village_id": village_id,
                "district": villages[village_id]["district"],
                "week_start": week_start,
                "predicted_risk": pred["predicted_risk"],
                "probability_low": float(pred["probability_low"]),
                "probability_medium": float(pred["probability_medium"]),
                "probability_high": float(pred["probability_high"]),
                "probability_sum": float(pred["probability_sum"]),
                "model_version": str(metadata.get("selected_model", "XGBoost"))
                    + (f" | {metadata.get('schema_version')}" if metadata.get("schema_version") else ""),
                "submitted_by": user_id,
                "is_synthetic": True,
                "data_scope": "Synthetic sandbox",
            })

        prediction_result = (
            admin.table("weekly_predictions")
            .insert(prediction_payload)
            .execute()
        )
        saved_predictions = prediction_result.data or []
        prediction_by_village_id = {row["village_id"]: row for row in saved_predictions}
        if len(prediction_by_village_id) != 60:
            raise RuntimeError("Supabase did not return all 60 saved predictions.")

        explanation_by_village = {row["village_id"]: row for row in explanations}
        shap_payload = []
        alert_payload = []
        for village_id in village_ids:
            pred = prediction_by_village_id[village_id]
            explanation = explanation_by_village[village_id]
            factors = explanation.get("top_factors") or []
            summary = "Top model factors: " + ", ".join(
                f"{item.get('feature', 'feature')} ({float(item.get('shap_value', 0)):+.4f})"
                for item in factors[:5]
            )
            shap_payload.append({
                "prediction_id": pred["id"],
                "village_id": village_id,
                "district": villages[village_id]["district"],
                "explained_class": explanation["explained_class"],
                "top_factors": factors,
                "summary": summary,
                "is_synthetic": True,
                "data_scope": "Synthetic sandbox",
            })

            if pred["predicted_risk"] in ("Medium", "High"):
                risk = pred["predicted_risk"]
                alert_payload.append({
                    "prediction_id": pred["id"],
                    "village_id": village_id,
                    "village_name": villages[village_id]["village_name"],
                    "district": villages[village_id]["district"],
                    "week_start": week_start,
                    "predicted_risk": risk,
                    "trigger_summary": (
                        f"The weekly model classified {village_id} as {risk} risk. "
                        "This is a synthetic research signal, not a confirmed outbreak."
                    ),
                    "recommended_actions": [
                        "Verify the reported weekly measurements and case counts.",
                        "Arrange a field-level review of the village water sources.",
                        "Escalate to the responsible public-health officer if the signal is corroborated.",
                    ],
                    "is_synthetic": True,
                    "data_scope": "Synthetic sandbox",
                })

        admin.table("weekly_shap_explanations").insert(shap_payload).execute()
        if alert_payload:
            admin.table("weekly_alerts").insert(alert_payload).execute()

        admin.table("weekly_batches").update({"status": "processed"}).eq("id", batch_id).execute()
        return batch_id

    except HTTPException:
        if batch_id:
            try:
                admin.table("weekly_batches").delete().eq("id", batch_id).execute()
            except Exception:
                pass
        raise
    except Exception as error:
        if batch_id:
            try:
                admin.table("weekly_batches").delete().eq("id", batch_id).execute()
            except Exception:
                pass
        raise HTTPException(
            status_code=500,
            detail=f"Could not persist the complete weekly batch. No partial batch should be retained. Database error: {str(error)[:500]}",
        )


app = FastAPI(
    title="Water-Borne Disease Risk Prediction API",
    description=(
        "Research prototype using the existing weekly XGBoost model, "
        "spatiotemporal inference pipeline and optional Supabase persistence."
    ),
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "Water-Borne Disease Risk Prediction API",
        "status": "running",
        "documentation": "/docs",
    }


@app.get("/health")
def health():
    files = {
        "history": HISTORY_FILE,
        "model": MODEL_FILE,
        "inference_script": INFERENCE_SCRIPT,
    }
    checks = {name: path.exists() for name, path in files.items()}
    return {
        "status": "healthy" if all(checks.values()) else "missing_files",
        "checks": checks,
        "supabase_persistence_enabled": SUPABASE_ENABLED,
    }



@app.get("/weekly/dashboard")
def weekly_dashboard(profile: dict[str, Any] | None = Depends(get_authenticated_profile)):
    """Return dashboard aggregates from processed weekly ML batches only."""
    if profile is None:
        raise HTTPException(status_code=401, detail="Sign in to view the weekly dashboard.")

    _, admin = get_supabase_clients()
    supported = get_supported_villages(admin)
    scopes = set(profile.get("district_scopes") or [])
    is_global = profile.get("role") == "Administrator" or "ALL" in scopes
    visible_villages = supported if is_global else [
        row for row in supported if row.get("district") in scopes
    ]
    visible_ids = {row["village_id"] for row in visible_villages}
    visible_districts = {row["district"] for row in visible_villages}

    batches = (
        admin.table("weekly_batches")
        .select("id, week_start, status")
        .eq("status", "processed")
        .eq("data_scope", "Synthetic sandbox")
        .order("week_start", desc=True)
        .limit(12)
        .execute().data or []
    )

    trends = []
    latest_predictions = []
    latest_week = None
    for batch in reversed(batches):
        rows = (
            admin.table("weekly_predictions")
            .select("village_id, district, predicted_risk, probability_low, probability_medium, probability_high")
            .eq("batch_id", batch["id"])
            .eq("data_scope", "Synthetic sandbox")
            .execute().data or []
        )
        rows = [row for row in rows if row.get("village_id") in visible_ids]
        counts = {
            "low": sum(1 for row in rows if row.get("predicted_risk") == "Low"),
            "medium": sum(1 for row in rows if row.get("predicted_risk") == "Medium"),
            "high": sum(1 for row in rows if row.get("predicted_risk") == "High"),
        }
        trends.append({
            "week_start": batch["week_start"],
            "label": batch["week_start"],
            **counts,
        })
        if batches and batch["id"] == batches[0]["id"]:
            latest_predictions = rows
            latest_week = batch["week_start"]

    latest_counts = {
        "low": sum(1 for row in latest_predictions if row.get("predicted_risk") == "Low"),
        "medium": sum(1 for row in latest_predictions if row.get("predicted_risk") == "Medium"),
        "high": sum(1 for row in latest_predictions if row.get("predicted_risk") == "High"),
    }
    village_map = {row["village_id"]: row for row in visible_villages}
    map_villages = []
    for prediction in latest_predictions:
        village = village_map.get(prediction["village_id"])
        if not village:
            continue
        probabilities = {
            "low": float(prediction.get("probability_low") or 0),
            "medium": float(prediction.get("probability_medium") or 0),
            "high": float(prediction.get("probability_high") or 0),
        }
        map_villages.append({
            "village_id": prediction["village_id"],
            "village_name": village["village_name"],
            "district": village["district"],
            "latitude": village["latitude"],
            "longitude": village["longitude"],
            "predicted_risk": prediction["predicted_risk"],
            "probabilities": probabilities,
            "prediction_confidence_pct": round(max(probabilities.values()) * 100, 2),
        })

    district_counts = {}
    for village in visible_villages:
        district_counts.setdefault(village["district"], {
            "district": village["district"], "low": 0, "medium": 0, "high": 0,
            "total_villages": 0,
        })
        district_counts[village["district"]]["total_villages"] += 1
    for prediction in latest_predictions:
        district = prediction.get("district")
        if district in district_counts:
            key = str(prediction.get("predicted_risk", "")).lower()
            if key in ("low", "medium", "high"):
                district_counts[district][key] += 1

    alerts = (
        admin.table("weekly_alerts")
        .select("id, village_id, village_name, district, week_start, predicted_risk, trigger_summary, recommended_actions, status")
        .eq("data_scope", "Synthetic sandbox")
        .order("created_at", desc=True)
        .limit(50)
        .execute().data or []
    )
    recent_alerts = [{
        "id": row["id"],
        "village_id": row["village_id"],
        "village_name": row["village_name"],
        "district": row["district"],
        "week_start": row["week_start"],
        "predicted_risk": row["predicted_risk"],
        "trigger_summary": row["trigger_summary"],
        "recommended_actions": row.get("recommended_actions") or [],
        "status": row["status"],
    } for row in alerts if row.get("district") in visible_districts][:8]

    return {
        "data_scope": "Synthetic sandbox",
        "latest_week": latest_week,
        "total_villages": len(visible_villages),
        "predicted_villages": len(latest_predictions),
        "risk_counts": latest_counts,
        "weekly_trends": trends,
        "district_distribution": list(district_counts.values()),
        "villages": map_villages,
        "recent_alerts": recent_alerts,
    }


@app.get("/weekly/villages")
def weekly_villages(profile: dict[str, Any] | None = Depends(get_authenticated_profile)):
    if profile is None:
        raise HTTPException(status_code=401, detail="Sign in to load registered villages.")
    _, admin = get_supabase_clients()
    villages = get_supported_villages(admin)
    if profile.get("role") == "Administrator" or "ALL" in set(profile.get("district_scopes") or []):
        visible = villages
    else:
        allowed = set(profile.get("district_scopes") or [])
        visible = [row for row in villages if row["district"] in allowed]
    return {"villages": visible, "total_supported": len(villages)}


@app.get("/weekly/batches/{week_start}")
def weekly_batch_progress(week_start: date, profile: dict[str, Any] | None = Depends(get_authenticated_profile)):
    if profile is None:
        raise HTTPException(status_code=401, detail="Sign in to view weekly batch progress.")
    _, admin = get_supabase_clients()
    batch_rows = (
        admin.table("weekly_batches")
        .select("id, week_start, expected_villages, status, created_by, data_scope")
        .eq("week_start", week_start.isoformat())
        .eq("data_scope", "Synthetic sandbox")
        .limit(1).execute().data or []
    )
    supported = get_supported_villages(admin)
    expected_ids = {row["village_id"] for row in supported}
    if not batch_rows:
        return {"batch": None, "completed_villages": 0, "expected_villages": 60,
                "missing_village_ids": sorted(expected_ids), "ready_for_prediction": False}
    batch = batch_rows[0]
    observations = (
        admin.table("weekly_observations").select("village_id, district")
        .eq("batch_id", batch["id"]).execute().data or []
    )
    saved_ids = {row["village_id"] for row in observations}
    return {"batch": batch, "completed_villages": len(saved_ids), "expected_villages": 60,
            "missing_village_ids": sorted(expected_ids - saved_ids),
            "ready_for_prediction": len(saved_ids) == 60 and batch["status"] in ("draft", "ready", "failed")}


@app.post("/weekly/manual-entry")
def save_weekly_manual_entry(entry: WeeklyManualEntry, profile: dict[str, Any] | None = Depends(get_authenticated_profile)):
    if profile is None:
        raise HTTPException(status_code=401, detail="Sign in before saving weekly observations.")
    if entry.week_start.weekday() != 0:
        raise HTTPException(status_code=422, detail="week_start must be a Monday (ISO week start).")
    _, admin = get_supabase_clients()
    villages = get_supported_villages(admin)
    village_map = {row["village_id"]: row for row in villages}
    village = village_map.get(entry.village_id.strip())
    if village is None:
        raise HTTPException(status_code=422, detail="This village is not supported by the current 60-village ML model.")
    validate_user_district_access(profile, {village["district"]})
    if village.get("is_synthetic") is not True or village.get("data_scope") != "Synthetic sandbox":
        raise HTTPException(status_code=409, detail="Manual entry is currently restricted to Synthetic sandbox villages.")
    batch = get_or_create_weekly_draft(admin, entry.week_start, profile["id"])
    existing = (
        admin.table("weekly_observations").select("id")
        .eq("batch_id", batch["id"]).eq("village_id", entry.village_id.strip())
        .limit(1).execute().data or []
    )
    if existing:
        raise HTTPException(status_code=409, detail=f"{entry.village_id} already has an entry for this week.")
    payload = {
        "batch_id": batch["id"], "village_uuid": village["id"],
        "village_id": village["village_id"], "district": village["district"],
        "week_start": entry.week_start.isoformat(), "week_of_year": entry.week_start.isocalendar().week,
        "population": int(village["population"]), "latitude": float(village["latitude"]),
        "longitude": float(village["longitude"]), "water_source_id": village["water_source_id"],
        "water_source_type": village["water_source_type"], "rainfall_mm": entry.rainfall_mm,
        "temperature_c": entry.temperature_c, "humidity_percent": entry.humidity_percent,
        "flood_flag": entry.flood_flag, "sanitation_coverage_percent": entry.sanitation_coverage_percent,
        "water_supply_interruption_days": entry.water_supply_interruption_days,
        "stagnant_water_sites": entry.stagnant_water_sites, "turbidity_ntu": entry.turbidity_ntu,
        "e_coli_cfu_100ml": entry.e_coli_cfu_100ml, "residual_chlorine_mg_l": entry.residual_chlorine_mg_l,
        "ph": entry.ph, "tds_mg_l": entry.tds_mg_l,
        "diarrhoea_cases_reported": entry.diarrhoea_cases_reported,
        "fever_cases_reported": entry.fever_cases_reported, "submission_source": "manual",
        "submitted_by": profile["id"], "is_synthetic": True, "data_scope": "Synthetic sandbox",
    }
    try:
        admin.table("weekly_observations").insert(payload).execute()
    except Exception as error:
        raise HTTPException(status_code=409, detail=f"Could not save this entry; it may already exist. Database response: {str(error)[:300]}")
    saved = admin.table("weekly_observations").select("village_id").eq("batch_id", batch["id"]).execute().data or []
    saved_ids = {row["village_id"] for row in saved}
    return {"message": "Weekly observation saved as a draft. No prediction has been run.",
            "batch_id": batch["id"], "week_start": entry.week_start.isoformat(),
            "completed_villages": len(saved_ids), "expected_villages": 60,
            "missing_village_ids": sorted(set(village_map) - saved_ids),
            "ready_for_prediction": len(saved_ids) == 60}




@app.post("/weekly/batches/{batch_id}/predict")
def predict_manual_weekly_batch(
    batch_id: str,
    profile: dict[str, Any] | None = Depends(get_authenticated_profile),
):
    if profile is None:
        raise HTTPException(status_code=401, detail="Sign in before running weekly prediction.")
    if not all([HISTORY_FILE.exists(), MODEL_FILE.exists(), INFERENCE_SCRIPT.exists()]):
        raise HTTPException(status_code=500, detail="Required ML files are missing.")

    _, admin = get_supabase_clients()
    batches = (
        admin.table("weekly_batches")
        .select("id, week_start, expected_villages, status, data_scope, is_synthetic")
        .eq("id", batch_id).limit(1).execute().data or []
    )
    if not batches:
        raise HTTPException(status_code=404, detail="Weekly batch was not found.")
    batch = batches[0]
    if batch.get("data_scope") != "Synthetic sandbox" or batch.get("is_synthetic") is not True:
        raise HTTPException(status_code=409, detail="The current weekly model only supports Synthetic sandbox batches.")
    if batch["status"] not in ("draft", "ready", "failed"):
        raise HTTPException(status_code=409, detail=f"This batch is {batch['status']} and cannot be processed.")

    observations = (
        admin.table("weekly_observations")
        .select("*").eq("batch_id", batch_id).execute().data or []
    )
    supported_villages = get_supported_villages(admin)
    supported_ids = {row["village_id"] for row in supported_villages}
    observation_ids = {row["village_id"] for row in observations}
    if len(observations) != 60 or observation_ids != supported_ids:
        missing = sorted(supported_ids - observation_ids)
        unexpected = sorted(observation_ids - supported_ids)
        raise HTTPException(
            status_code=409,
            detail={"message": f"Prediction requires exactly the 60 supported village entries; found {len(observations)}.",
                    "missing_village_ids": missing[:20], "unexpected_village_ids": unexpected[:20]},
        )

    districts = {row["district"] for row in observations}
    validate_user_district_access(profile, districts)

    input_rows = []
    for row in observations:
        input_rows.append({column: row.get(column) for column in WEEKLY_COLUMNS})
    frame = pd.DataFrame(input_rows, columns=WEEKLY_COLUMNS)
    week_start, validated_rows = validate_weekly_csv(frame)
    csv_bytes = frame.to_csv(index=False).encode("utf-8")

    # Claim the batch before inference to prevent two users processing it simultaneously.
    claimed = (
        admin.table("weekly_batches")
        .update({"status": "processing"})
        .eq("id", batch_id)
        .in_("status", ["draft", "ready", "failed"])
        .select("id").execute().data or []
    )
    if not claimed:
        raise HTTPException(status_code=409, detail="Another request has already started processing this batch.")

    try:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            input_file = temp_path / "weekly_manual_observations.csv"
            output_dir = temp_path / "outputs"
            input_file.write_bytes(csv_bytes)
            output_dir.mkdir()
            command = [
                sys.executable, str(INFERENCE_SCRIPT),
                "--history", str(HISTORY_FILE),
                "--new-observations", str(input_file),
                "--bundle", str(MODEL_FILE),
                "--output-dir", str(output_dir),
            ]
            result = subprocess.run(command, capture_output=True, text=True, timeout=300)
            if result.returncode != 0:
                raise RuntimeError("Inference failed: " + result.stderr[-3500:])

            predictions_frame = pd.read_csv(output_dir / "predictions.csv")
            explanations_frame = pd.read_csv(output_dir / "shap_explanations.csv")
            with open(output_dir / "inference_metadata.json", "r", encoding="utf-8") as metadata_file:
                metadata = json.load(metadata_file)
            predictions = predictions_frame.to_dict(orient="records")
            explanations = [{
                "village_id": row["village_id"],
                "week_start": row["week_start"],
                "predicted_risk": row["predicted_risk"],
                "explained_class": row["explained_class"],
                "top_factors": json.loads(row["top_10_shap_factors"]),
            } for row in explanations_frame.to_dict(orient="records")]

        village_map = {row["village_id"]: row for row in supported_villages}
        observation_map = {row["village_id"]: row for row in observations}
        prediction_map = {row["village_id"]: row for row in predictions}
        explanation_map = {row["village_id"]: row for row in explanations}
        if set(prediction_map) != supported_ids or set(explanation_map) != supported_ids:
            raise RuntimeError("Inference did not return exactly one prediction and explanation per supported village.")

        prediction_payload = []
        for village_id in sorted(supported_ids):
            village = village_map[village_id]
            observation = observation_map[village_id]
            pred = prediction_map[village_id]
            prediction_payload.append({
                "batch_id": batch_id,
                "weekly_observation_id": observation["id"],
                "village_uuid": village["id"],
                "village_id": village_id,
                "district": village["district"],
                "week_start": week_start,
                "predicted_risk": pred["predicted_risk"],
                "probability_low": float(pred["probability_low"]),
                "probability_medium": float(pred["probability_medium"]),
                "probability_high": float(pred["probability_high"]),
                "probability_sum": float(pred["probability_sum"]),
                "model_version": str(metadata.get("selected_model", "XGBoost")) + (f" | {metadata.get('schema_version')}" if metadata.get("schema_version") else ""),
                "submitted_by": profile["id"],
                "is_synthetic": True,
                "data_scope": "Synthetic sandbox",
            })
        saved_predictions = admin.table("weekly_predictions").insert(prediction_payload).execute().data or []
        if len(saved_predictions) != 60:
            raise RuntimeError("Database did not return all 60 saved predictions.")

        shap_payload = []
        alert_payload = []
        saved_prediction_map = {row["village_id"]: row for row in saved_predictions}
        for village_id in sorted(supported_ids):
            pred = saved_prediction_map[village_id]
            explanation = explanation_map[village_id]
            factors = explanation.get("top_factors") or []
            summary = "Top model factors: " + ", ".join(
                f"{item.get('feature', 'feature')} ({float(item.get('shap_value', 0)):+.4f})"
                for item in factors[:5]
            )
            shap_payload.append({
                "prediction_id": pred["id"], "village_id": village_id,
                "district": village_map[village_id]["district"],
                "explained_class": explanation["explained_class"],
                "top_factors": factors, "summary": summary,
                "is_synthetic": True, "data_scope": "Synthetic sandbox",
            })
            if pred["predicted_risk"] in ("Medium", "High"):
                risk = pred["predicted_risk"]
                alert_payload.append({
                    "prediction_id": pred["id"], "village_id": village_id,
                    "village_name": village_map[village_id]["village_name"],
                    "district": village_map[village_id]["district"],
                    "week_start": week_start, "predicted_risk": risk,
                    "trigger_summary": f"The weekly model classified {village_id} as {risk} risk. This is a synthetic research signal, not a confirmed outbreak.",
                    "recommended_actions": [
                        "Verify the reported weekly measurements and case counts.",
                        "Arrange a field-level review of the village water sources.",
                        "Escalate to the responsible public-health officer if the signal is corroborated.",
                    ],
                    "is_synthetic": True, "data_scope": "Synthetic sandbox",
                })
        admin.table("weekly_shap_explanations").insert(shap_payload).execute()
        if alert_payload:
            admin.table("weekly_alerts").insert(alert_payload).execute()
        admin.table("weekly_batches").update({"status": "processed"}).eq("id", batch_id).execute()

        return {
            "status": "success",
            "message": "Weekly manual-entry batch predicted and saved successfully.",
            "predictions": predictions,
            "explanations": explanations,
            "metadata": metadata,
            "persistence": {"enabled": True, "saved": True, "batch_id": batch_id,
                            "message": "Predictions, SHAP explanations and risk alerts were saved against the existing manual-entry batch."},
        }
    except Exception as error:
        try:
            # Keep submitted observations for correction/retry, but remove incomplete generated outputs.
            admin.table("weekly_predictions").delete().eq("batch_id", batch_id).execute()
            admin.table("weekly_batches").update({"status": "failed"}).eq("id", batch_id).execute()
        except Exception:
            pass
        if isinstance(error, HTTPException):
            raise
        raise HTTPException(status_code=500, detail=f"Weekly prediction failed. Draft observations were retained for retry. {str(error)[:500]}")



@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    profile: dict[str, Any] | None = Depends(get_authenticated_profile),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a CSV file.")

    if not all([HISTORY_FILE.exists(), MODEL_FILE.exists(), INFERENCE_SCRIPT.exists()]):
        raise HTTPException(status_code=500, detail="Required ML files are missing.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded CSV is empty.")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds the 10 MB upload limit.")

    try:
        frame = pd.read_csv(io.BytesIO(content))
        week_start, input_rows = validate_weekly_csv(frame)

        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            input_file = temp_path / "new_observations.csv"
            output_dir = temp_path / "outputs"
            input_file.write_bytes(content)
            output_dir.mkdir()

            command = [
                sys.executable,
                str(INFERENCE_SCRIPT),
                "--history", str(HISTORY_FILE),
                "--new-observations", str(input_file),
                "--bundle", str(MODEL_FILE),
                "--output-dir", str(output_dir),
            ]
            result = subprocess.run(
                command,
                capture_output=True,
                text=True,
                timeout=300,
            )
            if result.returncode != 0:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "message": "Inference failed. Check the uploaded weekly data.",
                        "error": result.stderr[-4000:],
                    },
                )

            predictions_frame = pd.read_csv(output_dir / "predictions.csv")
            explanations_frame = pd.read_csv(output_dir / "shap_explanations.csv")
            with open(output_dir / "inference_metadata.json", "r", encoding="utf-8") as metadata_file:
                metadata = json.load(metadata_file)

            predictions = predictions_frame.to_dict(orient="records")
            explanation_records = []
            for record in explanations_frame.to_dict(orient="records"):
                explanation_records.append({
                    "village_id": record["village_id"],
                    "week_start": record["week_start"],
                    "predicted_risk": record["predicted_risk"],
                    "explained_class": record["explained_class"],
                    "top_factors": json.loads(record["top_10_shap_factors"]),
                })

        batch_id = None
        persistence = {
            "enabled": SUPABASE_ENABLED,
            "saved": False,
            "message": "Local inference only; Supabase persistence is not configured.",
        }
        if profile is not None:
            batch_id = persist_weekly_results(
                profile,
                week_start,
                input_rows,
                predictions,
                explanation_records,
                metadata,
            )
            persistence = {
                "enabled": True,
                "saved": True,
                "batch_id": batch_id,
                "message": "Observations, predictions, SHAP explanations and risk alerts were saved.",
            }

        return {
            "status": "success",
            "message": "Predictions generated successfully.",
            "predictions": predictions,
            "explanations": explanation_records,
            "metadata": metadata,
            "persistence": persistence,
        }

    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Prediction process timed out.")
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error))


# Weekly API endpoints consumed by the application pages.
def _weekly_visible_districts(profile: dict[str, Any]) -> set[str] | None:
    scopes = set(profile.get("district_scopes") or [])
    if profile.get("role") == "Administrator" or "ALL" in scopes:
        return None
    return scopes


@app.get("/api/villages/records")
def api_weekly_village_records(profile: dict[str, Any] = Depends(get_authenticated_profile)):
    _, admin = get_supabase_clients()
    scope = _weekly_visible_districts(profile)
    villages = get_supported_villages(admin)
    if scope is not None:
        villages = [v for v in villages if v["district"] in scope]
    observations = admin.table("weekly_observations").select("*").eq("data_scope", "Synthetic sandbox").order("week_start", desc=True).limit(1000).execute().data or []
    if scope is not None:
        observations = [o for o in observations if o.get("district") in scope]
    predictions = admin.table("weekly_predictions").select("*").eq("data_scope", "Synthetic sandbox").order("generated_at", desc=True).limit(1000).execute().data or []
    pred_by_obs = {p.get("weekly_observation_id"): p for p in predictions}
    village_by_id = {v["village_id"]: v for v in villages}
    return {"records": [
        {"id": o["id"], "village_id": o["village_id"], "village_name": village_by_id.get(o["village_id"], {}).get("village_name", o["village_id"]),
         "district": o["district"], "week_start": o["week_start"], "measurements": {k:o.get(k) for k in WEEKLY_COLUMNS[8:]},
         "submission_source": o.get("submission_source"), "predicted_risk": pred_by_obs.get(o["id"], {}).get("predicted_risk"),
         "probabilities": {"low":pred_by_obs.get(o["id"], {}).get("probability_low"), "medium":pred_by_obs.get(o["id"], {}).get("probability_medium"), "high":pred_by_obs.get(o["id"], {}).get("probability_high")}}
        for o in observations
    ], "total":len(observations), "data_scope":"Synthetic sandbox"}


@app.get("/api/predictions/history")
def api_weekly_prediction_history(profile: dict[str, Any] = Depends(get_authenticated_profile)):
    _, admin = get_supabase_clients()
    scope = _weekly_visible_districts(profile)
    rows = admin.table("weekly_predictions").select("*").eq("data_scope", "Synthetic sandbox").order("generated_at", desc=True).limit(1000).execute().data or []
    if scope is not None:
        rows = [r for r in rows if r.get("district") in scope]
    return {"predictions": rows, "total":len(rows), "data_scope":"Synthetic sandbox"}


@app.get("/api/alerts")
def api_weekly_alerts(profile: dict[str, Any] = Depends(get_authenticated_profile)):
    _, admin = get_supabase_clients()
    scope = _weekly_visible_districts(profile)
    rows = admin.table("weekly_alerts").select("*").eq("data_scope", "Synthetic sandbox").order("created_at", desc=True).limit(500).execute().data or []
    if scope is not None:
        rows = [r for r in rows if r.get("district") in scope]
    return {"alerts":rows, "total":len(rows), "data_scope":"Synthetic sandbox"}


@app.patch("/api/alerts/{alert_id}")
def api_update_weekly_alert(alert_id: str, payload: dict[str, Any] = Body(...), profile: dict[str, Any] = Depends(get_authenticated_profile)):
    if profile.get("role") not in ("Administrator", "Health Officer"):
        raise HTTPException(status_code=403, detail="Only an Administrator or Health Officer can review alerts.")
    status = payload.get("status")
    if status not in ("New", "Reviewed", "Resolved"):
        raise HTTPException(status_code=422, detail="Invalid alert status.")
    _, admin = get_supabase_clients()
    existing = admin.table("weekly_alerts").select("id, district").eq("id", alert_id).eq("data_scope", "Synthetic sandbox").limit(1).execute().data or []
    if not existing:
        raise HTTPException(status_code=404, detail="Weekly alert not found.")
    validate_user_district_access(profile, {existing[0]["district"]})
    result = admin.table("weekly_alerts").update({"status":status, "reviewed_by":profile["id"], "reviewed_at":pd.Timestamp.utcnow().isoformat()}).eq("id", alert_id).eq("data_scope", "Synthetic sandbox").select("*").execute().data or []
    if not result:
        raise HTTPException(status_code=404, detail="Weekly alert not found.")
    return result[0]


@app.get("/api/forecasts")
def api_weekly_forecast_trends(profile: dict[str, Any] = Depends(get_authenticated_profile)):
    # The current model is a weekly risk classifier, not a future case-count forecaster.
    return weekly_dashboard(profile)


@app.get("/api/uploads")
def api_weekly_batches(profile: dict[str, Any] = Depends(get_authenticated_profile)):
    _, admin = get_supabase_clients()
    scope = _weekly_visible_districts(profile)
    batches = admin.table("weekly_batches").select("*").eq("data_scope", "Synthetic sandbox").order("week_start", desc=True).limit(200).execute().data or []
    observations = admin.table("weekly_observations").select("batch_id, district").eq("data_scope", "Synthetic sandbox").execute().data or []
    if scope is not None:
        allowed_batch_ids = {o["batch_id"] for o in observations if o.get("district") in scope}
        batches = [b for b in batches if b["id"] in allowed_batch_ids]
    counts = {}
    for o in observations:
        counts[o["batch_id"]] = counts.get(o["batch_id"], 0) + 1
    return {"batches":[{**b, "saved_observations":counts.get(b["id"],0)} for b in batches], "total":len(batches), "data_scope":"Synthetic sandbox"}


@app.get("/api/explainability")
def api_weekly_explanations(village_id: str | None = None, profile: dict[str, Any] = Depends(get_authenticated_profile)):
    _, admin = get_supabase_clients()
    scope = _weekly_visible_districts(profile)
    query = admin.table("weekly_shap_explanations").select("*").eq("data_scope", "Synthetic sandbox").order("created_at", desc=True).limit(500)
    if village_id:
        query = query.eq("village_id", village_id)
    rows = query.execute().data or []
    if scope is not None:
        rows = [r for r in rows if r.get("district") in scope]
    return {"explanations":rows, "total":len(rows), "data_scope":"Synthetic sandbox"}
