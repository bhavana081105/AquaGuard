#!/usr/bin/env python3
"""
AquaGuard ML inference pipeline
-------------------------------
Uses the already-trained XGBoost bundle. It does NOT train a model.

Inputs:
  1) Historical reference CSV (the training dataset, through 2025-12-08)
  2) New weekly observations CSV (without future target columns)

The new CSV must contain observations for all villages in the reference dataset
for each new week, because spatial peer features require village-level coverage.

Example:
  python infer_waterborne_risk.py \
    --history aquaguard_weekly_dataset.csv \
    --new-observations new_weekly_observations.csv \
    --bundle artifacts/waterborne_risk_model_bundle.joblib \
    --output-dir inference_outputs

Outputs:
  predictions.csv
  shap_explanations.csv
  inference_metadata.json
"""

import argparse
import json
import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import shap


RAW_REQUIRED = [
    "village_id", "week_start", "week_of_year", "population",
    "latitude", "longitude", "water_source_id", "water_source_type",
    "rainfall_mm", "temperature_c", "humidity_percent", "flood_flag",
    "sanitation_coverage_percent", "water_supply_interruption_days",
    "stagnant_water_sites", "turbidity_ntu", "e_coli_cfu_100ml",
    "residual_chlorine_mg_l", "ph", "tds_mg_l",
    "diarrhoea_cases_reported", "fever_cases_reported",
]

TARGET_COLUMNS = {
    "cases_next_14d", "outbreak_next_14d",
    "risk_level_next_14d", "eval_only_outbreak_event_id",
}

FEATURES = [
    "rainfall_mm", "rain_lag1", "rain_lag2", "rain_roll4",
    "temperature_c", "humidity_percent", "flood_flag", "ws", "wc",
    "population", "src_code", "sanitation_coverage_percent",
    "water_supply_interruption_days", "stagnant_water_sites",
    "turbidity_ntu", "turb_roll4", "e_coli_cfu_100ml", "ecoli_roll4",
    "residual_chlorine_mg_l", "ph", "tds_mg_l",
    "diarrhoea_cases_reported", "diar_lag1", "diar_lag2",
    "diar_roll4", "diar_roll12", "fever_cases_reported", "fever_roll4",
    "same_source_lag1", "same_source_lag2", "nearby_lag1", "nearby_lag2",
]


def haversine_matrix(latitudes, longitudes):
    """Pairwise great-circle distances in kilometres."""
    lat = np.radians(np.asarray(latitudes, dtype=float))
    lon = np.radians(np.asarray(longitudes, dtype=float))
    dlat = lat[:, None] - lat[None, :]
    dlon = lon[:, None] - lon[None, :]
    a = (
        np.sin(dlat / 2.0) ** 2
        + np.cos(lat[:, None]) * np.cos(lat[None, :])
        * np.sin(dlon / 2.0) ** 2
    )
    return 6371.0088 * 2.0 * np.arcsin(np.sqrt(np.clip(a, 0, 1)))


def normalize_rows(matrix):
    totals = matrix.sum(axis=1, keepdims=True)
    return matrix / np.where(totals == 0, 1.0, totals)


def engineer_inference_features(raw, source_type_mapping):
    """
    Inference-only feature engineering.
    Does not require or read future target labels.
    Historical and new weekly rows must be supplied together.
    """
    missing = sorted(set(RAW_REQUIRED) - set(raw.columns))
    if missing:
        raise ValueError(f"Input data is missing required columns: {missing}")

    d = raw.copy()
    d["week_start"] = pd.to_datetime(d["week_start"], errors="raise")

    # Match the training convention if week_of_year was omitted.
    if d["week_of_year"].isna().any():
        iso_week = d["week_start"].dt.isocalendar().week.astype(int)
        d["week_of_year"] = d["week_of_year"].fillna(iso_week)

    d = d.sort_values(["village_id", "week_start"]).reset_index(drop=True)

    if d.duplicated(["village_id", "week_start"]).any():
        raise ValueError("Duplicate village_id + week_start records found.")

    unknown_sources = sorted(
        set(d["water_source_type"].dropna().astype(str))
        - set(source_type_mapping)
    )
    if unknown_sources:
        raise ValueError(
            "Unseen water_source_type value(s) not present in the trained "
            f"model mapping: {unknown_sources}"
        )

    grouped = d.groupby("village_id", sort=False)

    def rolling_mean(column, window):
        return grouped[column].transform(
            lambda s: s.rolling(window, min_periods=1).mean()
        )

    # Environmental and health temporal features: current/past only.
    d["rain_lag1"] = grouped["rainfall_mm"].shift(1)
    d["rain_lag2"] = grouped["rainfall_mm"].shift(2)
    d["rain_roll4"] = rolling_mean("rainfall_mm", 4)
    d["ws"] = np.sin(2 * np.pi * d["week_of_year"] / 52.0)
    d["wc"] = np.cos(2 * np.pi * d["week_of_year"] / 52.0)
    d["turb_roll4"] = rolling_mean("turbidity_ntu", 4)
    d["ecoli_roll4"] = rolling_mean("e_coli_cfu_100ml", 4)
    d["diar_lag1"] = grouped["diarrhoea_cases_reported"].shift(1)
    d["diar_lag2"] = grouped["diarrhoea_cases_reported"].shift(2)
    d["diar_roll4"] = rolling_mean("diarrhoea_cases_reported", 4)
    d["diar_roll12"] = rolling_mean("diarrhoea_cases_reported", 12)
    d["fever_roll4"] = rolling_mean("fever_cases_reported", 4)

    d["src_code"] = (
        d["water_source_type"].astype(str)
        .map(source_type_mapping).astype(float)
    )

    # Static village metadata and spatial peer graph.
    meta = d.drop_duplicates("village_id").set_index("village_id")
    village_ids = list(meta.index)

    distances = haversine_matrix(
        meta.loc[village_ids, "latitude"].to_numpy(float),
        meta.loc[village_ids, "longitude"].to_numpy(float),
    )
    source_ids = meta.loc[village_ids, "water_source_id"].astype(str).to_numpy()

    same_source = (
        (source_ids[:, None] == source_ids[None, :])
        & ~np.eye(len(village_ids), dtype=bool)
    )
    nearby = (
        (distances <= 12.0)
        & ~np.eye(len(village_ids), dtype=bool)
        & ~same_source
    )

    source_weights = normalize_rows(same_source.astype(float))
    nearby_weights = normalize_rows(nearby.astype(float))

    pivot = d.pivot(
        index="week_start",
        columns="village_id",
        values="diarrhoea_cases_reported",
    ).reindex(columns=village_ids)

    population = meta.loc[village_ids, "population"].to_numpy(float)
    incidence = pivot.div(population, axis=1) * 1000.0

    source_peer = pd.DataFrame(
        incidence.to_numpy() @ source_weights.T,
        index=incidence.index,
        columns=village_ids,
    )
    nearby_peer = pd.DataFrame(
        incidence.to_numpy() @ nearby_weights.T,
        index=incidence.index,
        columns=village_ids,
    )

    d["source_peer_current"] = [
        source_peer.at[week, village]
        for week, village in zip(d["week_start"], d["village_id"])
    ]
    d["nearby_peer_current"] = [
        nearby_peer.at[week, village]
        for week, village in zip(d["week_start"], d["village_id"])
    ]

    d["same_source_lag1"] = (
        d.groupby("village_id")["source_peer_current"].shift(1)
    )
    d["same_source_lag2"] = (
        d.groupby("village_id")["source_peer_current"].shift(2)
    )
    d["nearby_lag1"] = (
        d.groupby("village_id")["nearby_peer_current"].shift(1)
    )
    d["nearby_lag2"] = (
        d.groupby("village_id")["nearby_peer_current"].shift(2)
    )

    return d


def main():
    parser = argparse.ArgumentParser(
        description="Generate waterborne disease risk predictions."
    )
    parser.add_argument("--history", required=True)
    parser.add_argument("--new-observations", required=True)
    parser.add_argument(
        "--bundle",
        default="artifacts/waterborne_risk_model_bundle.joblib",
    )
    parser.add_argument("--output-dir", default="inference_outputs")
    args = parser.parse_args()

    history_path = Path(args.history)
    new_path = Path(args.new_observations)
    bundle_path = Path(args.bundle)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    if not history_path.exists():
        raise FileNotFoundError(f"History CSV not found: {history_path}")
    if not new_path.exists():
        raise FileNotFoundError(f"New observations CSV not found: {new_path}")
    if not bundle_path.exists():
        raise FileNotFoundError(f"Model bundle not found: {bundle_path}")

    bundle = joblib.load(bundle_path)
    pipeline = bundle["pipeline"]
    feature_names = list(bundle["feature_names"])
    source_mapping = bundle["source_type_mapping"]
    class_names = list(bundle["class_names"])

    if feature_names != FEATURES:
        raise ValueError(
            "The bundle feature schema does not match this inference script. "
            "Do not proceed with a mismatched model/script."
        )

    history = pd.read_csv(history_path)
    new_obs = pd.read_csv(new_path)

    # The upload must be new observations, not target-labelled evaluation rows.
    new_obs = new_obs.drop(
        columns=[c for c in TARGET_COLUMNS if c in new_obs.columns],
        errors="ignore",
    )

    missing_new = sorted(set(RAW_REQUIRED) - set(new_obs.columns))
    if missing_new:
        raise ValueError(
            "New observations CSV is missing required input columns: "
            f"{missing_new}"
        )

    history["week_start"] = pd.to_datetime(history["week_start"])
    new_obs["week_start"] = pd.to_datetime(new_obs["week_start"])

    history_max = history["week_start"].max()
    new_min = new_obs["week_start"].min()

    if new_min <= history_max:
        raise ValueError(
            f"New observations must be strictly later than the latest "
            f"history date ({history_max.date()}). "
            f"First new date is {new_min.date()}."
        )

    history_villages = set(history["village_id"].astype(str).unique())
    new_obs["village_id"] = new_obs["village_id"].astype(str)

    for week, group in new_obs.groupby("week_start"):
        covered = set(group["village_id"])
        missing_villages = sorted(history_villages - covered)
        unexpected_villages = sorted(covered - history_villages)
        if missing_villages or unexpected_villages:
            raise ValueError(
                f"Week {week.date()} must contain exactly the reference "
                "villages for reliable spatial peer features. "
                f"Missing: {missing_villages[:10]}; "
                f"unexpected: {unexpected_villages[:10]}"
            )

    # Combine history and new rows. Remove target-derived columns from the
    # combined frame so inference never depends on future labels.
    combined = pd.concat([history, new_obs], ignore_index=True, sort=False)
    combined = combined.drop(
        columns=[c for c in TARGET_COLUMNS if c in combined.columns],
        errors="ignore",
    )

    engineered = engineer_inference_features(combined, source_mapping)

    new_dates = set(new_obs["week_start"].dt.normalize())
    prediction_rows = engineered[
        engineered["week_start"].dt.normalize().isin(new_dates)
    ].copy()

    # Ensure all requested village-week rows have the required lag history.
    required_spatial = [
        "diar_lag2", "same_source_lag2", "nearby_lag2"
    ]
    bad = prediction_rows[required_spatial].isna().any(axis=1)
    if bad.any():
        examples = prediction_rows.loc[
            bad, ["village_id", "week_start"] + required_spatial
        ].head(10)
        raise ValueError(
            "Some new observations lack required lag/spatial history. "
            "Check that at least two prior weekly records exist for every "
            f"village and peer group.\n{examples.to_string(index=False)}"
        )

    X_new = prediction_rows[feature_names].copy()

    # The complete saved pipeline applies the fitted imputer and classifier.
    probabilities = pipeline.predict_proba(X_new)
    predicted = pipeline.predict(X_new)

    prediction_output = prediction_rows[
        ["village_id", "week_start"]
    ].copy()
    prediction_output["predicted_risk"] = [
        class_names[int(i)] for i in predicted
    ]

    for class_index, class_name in enumerate(class_names):
        prediction_output[f"probability_{class_name.lower()}"] = (
            probabilities[:, class_index]
        )

    prediction_output["probability_sum"] = probabilities.sum(axis=1)
    prediction_output.to_csv(
        output_dir / "predictions.csv", index=False
    )

    # Explain each new prediction with the same fitted imputer and XGBoost.
    imputer = pipeline.named_steps["imputer"]
    model = pipeline.named_steps["model"]
    X_transformed = imputer.transform(X_new)
    transformed_names = imputer.get_feature_names_out(feature_names)

    explainer = shap.TreeExplainer(model)
    shap_values = explainer(X_transformed)

    values = shap_values.values
    if values.ndim != 3 or values.shape[2] != len(class_names):
        raise RuntimeError(
            "Unexpected SHAP output shape. Expected rows x features x classes; "
            f"received {values.shape}."
        )

    explanation_rows = []
    for row_index in range(len(prediction_rows)):
        class_index = int(predicted[row_index])
        contributions = values[row_index, :, class_index]
        order = np.argsort(np.abs(contributions))[::-1][:10]

        top_factors = []
        for feature_index in order:
            top_factors.append({
                "feature": str(transformed_names[feature_index]),
                "shap_value": float(contributions[feature_index]),
                "direction": (
                    "increases_predicted_class"
                    if contributions[feature_index] > 0
                    else "decreases_predicted_class"
                ),
            })

        explanation_rows.append({
            "village_id": str(prediction_rows.iloc[row_index]["village_id"]),
            "week_start": str(
                prediction_rows.iloc[row_index]["week_start"].date()
            ),
            "predicted_risk": class_names[class_index],
            "explained_class": class_names[class_index],
            "top_10_shap_factors": json.dumps(top_factors),
        })

    pd.DataFrame(explanation_rows).to_csv(
        output_dir / "shap_explanations.csv", index=False
    )

    metadata = {
        "selected_model": bundle.get("selected_model", "XGBoost"),
        "schema_version": bundle.get("schema_version"),
        "history_latest_week": str(history_max.date()),
        "new_observation_start": str(new_min.date()),
        "new_observation_end": str(new_obs["week_start"].max().date()),
        "history_rows": int(len(history)),
        "new_observation_rows": int(len(new_obs)),
        "prediction_rows": int(len(prediction_output)),
        "raw_feature_count": int(len(feature_names)),
        "transformed_feature_count": int(len(transformed_names)),
        "class_names": class_names,
        "training_data_note": bundle.get("training_data_note"),
        "warning": (
            "Predictions are based on a synthetic training dataset and are "
            "for research/demo purposes, not operational public-health use."
        ),
    }
    with open(output_dir / "inference_metadata.json", "w") as f:
        json.dump(metadata, f, indent=2, default=str)

    print("Inference completed successfully.")
    print("Predictions:", output_dir / "predictions.csv")
    print("SHAP explanations:", output_dir / "shap_explanations.csv")
    print("Metadata:", output_dir / "inference_metadata.json")
    print("\nPrediction preview:")
    print(prediction_output.head(10).to_string(index=False))


if __name__ == "__main__":
    main()
