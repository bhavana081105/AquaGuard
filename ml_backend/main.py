from fastapi.middleware.cors import CORSMiddleware
import json
import sys
import tempfile
import subprocess
from pathlib import Path

import pandas as pd
from fastapi import FastAPI, UploadFile, File, HTTPException


# Project paths
PROJECT_ROOT = Path(__file__).resolve().parent.parent

HISTORY_FILE = (
    PROJECT_ROOT / "ML_Final_Package" / "dataset" / "history.csv"
)

MODEL_FILE = (
    PROJECT_ROOT / "ML_Final_Package" / "model"
    / "waterborne_risk_model_bundle.joblib"
)

INFERENCE_SCRIPT = (
    PROJECT_ROOT / "ML_Final_Package" / "inference"
    / "infer_waterborne_risk.py"
)


app = FastAPI(
    title="Water-Borne Disease Risk Prediction API",
    description=(
        "Research prototype using an existing "
        "XGBoost model and spatiotemporal inference pipeline."
    ),
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
@app.get("/")
def home():
    return {
        "message": "Water-Borne Disease Risk Prediction API",
        "status": "running",
        "documentation": "/docs"
    }


@app.get("/health")
def health():
    files = {
        "history": HISTORY_FILE,
        "model": MODEL_FILE,
        "inference_script": INFERENCE_SCRIPT
    }

    checks = {
        name: path.exists()
        for name, path in files.items()
    }

    return {
        "status": (
            "healthy" if all(checks.values()) else "missing_files"
        ),
        "checks": checks
    }


@app.post("/predict")
async def predict(
    file: UploadFile = File(...)
):
    # Validate uploaded file
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a CSV file."
        )

    if not all([
        HISTORY_FILE.exists(),
        MODEL_FILE.exists(),
        INFERENCE_SCRIPT.exists()
    ]):
        raise HTTPException(
            status_code=500,
            detail="Required ML files are missing."
        )

    try:
        content = await file.read()

        if not content:
            raise HTTPException(
                status_code=400,
                detail="Uploaded CSV is empty."
            )

        with tempfile.TemporaryDirectory() as temp_dir:

            temp_path = Path(temp_dir)

            input_file = temp_path / "new_observations.csv"
            output_dir = temp_path / "outputs"

            input_file.write_bytes(content)

            output_dir.mkdir()

            # Execute the original inference pipeline.
            command = [
                sys.executable,
                str(INFERENCE_SCRIPT),
                "--history", str(HISTORY_FILE),
                "--new-observations", str(input_file),
                "--bundle", str(MODEL_FILE),
                "--output-dir", str(output_dir)
            ]

            result = subprocess.run(
                command,
                capture_output=True,
                text=True,
                timeout=300
            )

            if result.returncode != 0:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "message": "Inference failed. Check the uploaded data.",
                        "error": result.stderr[-4000:]
                    }
                )

            # Read generated outputs.
            predictions = pd.read_csv(
                output_dir / "predictions.csv"
            )

            explanations = pd.read_csv(
                output_dir / "shap_explanations.csv"
            )

            with open(
                output_dir / "inference_metadata.json",
                "r",
                encoding="utf-8"
            ) as metadata_file:
                metadata = json.load(metadata_file)

            # Convert SHAP JSON strings into structured objects.
            explanation_records = []

            for record in explanations.to_dict(orient="records"):
                factors = json.loads(
                    record["top_10_shap_factors"]
                )

                explanation_records.append({
                    "village_id": record["village_id"],
                    "week_start": record["week_start"],
                    "predicted_risk": record["predicted_risk"],
                    "explained_class": record["explained_class"],
                    "top_factors": factors
                })

            return {
                "status": "success",
                "message": "Predictions generated successfully.",
                "predictions": predictions.to_dict(
                    orient="records"
                ),
                "explanations": explanation_records,
                "metadata": metadata
            }

    except subprocess.TimeoutExpired:
        raise HTTPException(
            status_code=504,
            detail="Prediction process timed out."
        )

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )
