"""
Corrected chronological ML pipeline for the water-borne disease risk project.

Input: aquaguard_weekly_dataset.csv (the existing synthetic weekly dataset)
Outputs: artifacts/waterborne_risk_model_bundle.joblib and evaluation reports.

Run in Google Colab after uploading this script and CSV into the same session:
    !pip -q install xgboost joblib
    !python train_multiclass_model.py

The dataset is synthetic. Metrics are pipeline-development results, not real-world
public-health validation.
"""
from pathlib import Path
import json
import warnings

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.metrics import (
    accuracy_score, balanced_accuracy_score, classification_report,
    confusion_matrix, f1_score, log_loss,
)
from sklearn.pipeline import Pipeline
from sklearn.utils.class_weight import compute_sample_weight

warnings.filterwarnings("ignore", category=FutureWarning)

DATA_PATH = Path("aquaguard_weekly_dataset.csv")
OUT = Path("artifacts")
OUT.mkdir(exist_ok=True)

TARGET = "risk_level_next_14d"
LABELS = {"Low": 0, "Medium": 1, "High": 2}
CLASS_NAMES = ["Low", "Medium", "High"]

ENVIRONMENT = [
    "rainfall_mm", "rain_lag1", "rain_lag2", "rain_roll4",
    "temperature_c", "humidity_percent", "flood_flag", "ws", "wc",
    "population", "src_code", "sanitation_coverage_percent",
    "water_supply_interruption_days", "stagnant_water_sites",
    "turbidity_ntu", "turb_roll4", "e_coli_cfu_100ml", "ecoli_roll4",
    "residual_chlorine_mg_l", "ph", "tds_mg_l",
]
HEALTH = [
    "diarrhoea_cases_reported", "diar_lag1", "diar_lag2",
    "diar_roll4", "diar_roll12", "fever_cases_reported", "fever_roll4",
]
SPATIAL = ["same_source_lag1", "same_source_lag2", "nearby_lag1", "nearby_lag2"]
FEATURES = ENVIRONMENT + HEALTH + SPATIAL


def haversine_matrix(lat, lon):
    p = np.pi / 180.0
    lat1, lat2 = lat[:, None], lat[None, :]
    lon1, lon2 = lon[:, None], lon[None, :]
    a = (np.sin((lat2-lat1)*p/2)**2
         + np.cos(lat1*p)*np.cos(lat2*p)*np.sin((lon2-lon1)*p/2)**2)
    return 12742.0 * np.arcsin(np.sqrt(np.clip(a, 0, 1)))


def engineer_features(raw):
    required = {
        "village_id", "week_start", "week_of_year", "population",
        "latitude", "longitude", "water_source_id", "water_source_type",
        "rainfall_mm", "temperature_c", "humidity_percent", "flood_flag",
        "sanitation_coverage_percent", "water_supply_interruption_days",
        "stagnant_water_sites", "turbidity_ntu", "e_coli_cfu_100ml",
        "residual_chlorine_mg_l", "ph", "tds_mg_l",
        "diarrhoea_cases_reported", "fever_cases_reported", TARGET,
    }
    missing = sorted(required - set(raw.columns))
    if missing:
        raise ValueError(f"Dataset missing required columns: {missing}")

    d = raw.copy()
    d["week_start"] = pd.to_datetime(d["week_start"])
    d = d.sort_values(["village_id", "week_start"]).reset_index(drop=True)
    if d.duplicated(["village_id", "week_start"]).any():
        raise ValueError("Duplicate village_id + week_start records.")

    grouped = d.groupby("village_id", sort=False)

    def rolling_mean(column, window):
        return grouped[column].transform(
            lambda s: s.rolling(window, min_periods=1).mean()
        )

    # All rolling features use current/past observations only.
    d["rain_lag1"] = grouped["rainfall_mm"].shift(1)
    d["rain_lag2"] = grouped["rainfall_mm"].shift(2)
    d["rain_roll4"] = rolling_mean("rainfall_mm", 4)
    d["ws"] = np.sin(2*np.pi*d["week_of_year"]/52.0)
    d["wc"] = np.cos(2*np.pi*d["week_of_year"]/52.0)
    d["turb_roll4"] = rolling_mean("turbidity_ntu", 4)
    d["ecoli_roll4"] = rolling_mean("e_coli_cfu_100ml", 4)
    d["diar_lag1"] = grouped["diarrhoea_cases_reported"].shift(1)
    d["diar_lag2"] = grouped["diarrhoea_cases_reported"].shift(2)
    d["diar_roll4"] = rolling_mean("diarrhoea_cases_reported", 4)
    d["diar_roll12"] = rolling_mean("diarrhoea_cases_reported", 12)
    d["fever_roll4"] = rolling_mean("fever_cases_reported", 4)

    # Stable category codes are saved with the fitted model.
    source_types = sorted(d["water_source_type"].dropna().astype(str).unique())
    source_map = {value: index for index, value in enumerate(source_types)}
    d["src_code"] = d["water_source_type"].astype(str).map(source_map).astype(float)

    # Spatial graph from static village coordinates/source membership.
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

    def normalize_rows(matrix):
        totals = matrix.sum(axis=1, keepdims=True)
        return matrix / np.where(totals == 0, 1.0, totals)

    source_weights = normalize_rows(same_source.astype(float))
    nearby_weights = normalize_rows(nearby.astype(float))

    # Incidence is cases per 1,000 residents. Matrix multiplication is aligned
    # to a stable village order, and peer values are shifted before modeling.
    pivot = d.pivot(
        index="week_start", columns="village_id",
        values="diarrhoea_cases_reported"
    ).reindex(columns=village_ids)
    population = meta.loc[village_ids, "population"].to_numpy(float)
    incidence = pivot.div(population, axis=1) * 1000.0

    source_peer = pd.DataFrame(
        incidence.to_numpy() @ source_weights.T,
        index=incidence.index, columns=village_ids
    )
    nearby_peer = pd.DataFrame(
        incidence.to_numpy() @ nearby_weights.T,
        index=incidence.index, columns=village_ids
    )
    d["source_peer_current"] = [
        source_peer.at[week, village]
        for week, village in zip(d["week_start"], d["village_id"])
    ]
    d["nearby_peer_current"] = [
        nearby_peer.at[week, village]
        for week, village in zip(d["week_start"], d["village_id"])
    ]
    d["same_source_lag1"] = d.groupby("village_id")["source_peer_current"].shift(1)
    d["same_source_lag2"] = d.groupby("village_id")["source_peer_current"].shift(2)
    d["nearby_lag1"] = d.groupby("village_id")["nearby_peer_current"].shift(1)
    d["nearby_lag2"] = d.groupby("village_id")["nearby_peer_current"].shift(2)

    # eval_only_outbreak_event_id, cases_next_14d, outbreak_next_14d and
    # all other target-derived fields are intentionally excluded from FEATURES.
    d = d.dropna(
        subset=["diar_lag2", "same_source_lag2", "nearby_lag2", TARGET]
    ).copy()
    unexpected = set(d[TARGET].dropna().unique()) - set(LABELS)
    if unexpected:
        raise ValueError(f"Unexpected target labels: {unexpected}")
    d["target_encoded"] = d[TARGET].map(LABELS).astype(int)
    return d, source_map


def make_models():
    models = {
        "Random Forest": RandomForestClassifier(
            n_estimators=400, max_features="sqrt", min_samples_leaf=3,
            random_state=42, n_jobs=-1,
        ),
        "HistGradientBoosting": HistGradientBoostingClassifier(
            max_depth=4, learning_rate=0.06, max_iter=250,
            random_state=42, early_stopping=False,
        ),
    }
    try:
        from xgboost import XGBClassifier
        models["XGBoost"] = XGBClassifier(
            objective="multi:softprob", num_class=3, n_estimators=400,
            max_depth=4, learning_rate=0.05, subsample=0.8,
            colsample_bytree=0.8, reg_lambda=1.0,
            eval_metric="mlogloss", random_state=42, n_jobs=-1,
        )
    except ImportError:
        print("XGBoost unavailable; comparing Random Forest and HistGradientBoosting.")

    return models


def make_pipeline(estimator):
    return Pipeline([
        ("imputer", SimpleImputer(strategy="median", add_indicator=True)),
        ("model", estimator),
    ])


def calculate_metrics(y_true, probabilities):
    predicted = np.argmax(probabilities, axis=1)
    return {
        "accuracy": float(accuracy_score(y_true, predicted)),
        "balanced_accuracy": float(balanced_accuracy_score(y_true, predicted)),
        "macro_f1": float(f1_score(y_true, predicted, average="macro")),
        "weighted_f1": float(f1_score(y_true, predicted, average="weighted")),
        "log_loss": float(log_loss(y_true, probabilities, labels=[0, 1, 2])),
        "confusion_matrix": confusion_matrix(
            y_true, predicted, labels=[0, 1, 2]
        ).tolist(),
        "classification_report": classification_report(
            y_true, predicted, labels=[0, 1, 2],
            target_names=CLASS_NAMES, output_dict=True, zero_division=0
        ),
    }


def main():
    if not DATA_PATH.exists():
        raise FileNotFoundError(
            "aquaguard_weekly_dataset.csv must be in the current Colab folder."
        )

    raw = pd.read_csv(DATA_PATH)
    data, source_map = engineer_features(raw)
    X = data[FEATURES]
    y = data["target_encoded"]

    print("Original dataset:", raw.shape)
    print("Model-ready dataset:", X.shape)
    print("Feature count:", len(FEATURES), "(21 environment + 7 health + 4 spatial)")
    print("Target distribution:", data[TARGET].value_counts().to_dict())

    # The generator defines target(t) as reported cases at t+1 plus t+2.
    # Exclude anchors in the final 14 days before each test window so labels
    # from training cannot contain observations from the test period.
    folds = [
        ("2024", pd.Timestamp("2024-01-01"), pd.Timestamp("2025-01-01")),
        ("2025", pd.Timestamp("2025-01-01"), pd.Timestamp("2026-01-01")),
    ]
    metrics_rows, prediction_frames = [], []
    model_templates = make_models()

    for fold_name, test_start, test_end in folds:
        train_mask = data["week_start"] < test_start - pd.Timedelta(days=14)
        test_mask = data["week_start"].between(
            test_start, test_end, inclusive="left"
        )
        X_train, y_train = X.loc[train_mask], y.loc[train_mask]
        X_test, y_test = X.loc[test_mask], y.loc[test_mask]

        if X_train.empty or X_test.empty:
            raise ValueError(f"Empty train/test partition for {fold_name}.")
        if set(y_train.unique()) != {0, 1, 2}:
            raise ValueError(f"Training partition {fold_name} lacks a target class.")

        print(
            f"\n{fold_name} fold: train={len(X_train)}, test={len(X_test)}, "
            f"last training anchor={data.loc[train_mask, 'week_start'].max().date()}"
        )

        for model_name, estimator in model_templates.items():
            pipeline = make_pipeline(estimator)
            sample_weights = compute_sample_weight(
                class_weight="balanced", y=y_train
            )
            pipeline.fit(
                X_train, y_train, model__sample_weight=sample_weights
            )
            probabilities = pipeline.predict_proba(X_test)
            result = calculate_metrics(y_test, probabilities)

            metrics_rows.append({
                "fold": fold_name,
                "model": model_name,
                **{key: result[key] for key in (
                    "accuracy", "balanced_accuracy", "macro_f1",
                    "weighted_f1", "log_loss"
                )}
            })
            with open(
                OUT / f"report_{fold_name}_{model_name.lower().replace(' ', '_')}.json",
                "w", encoding="utf-8"
            ) as handle:
                json.dump(result, handle, indent=2)

            frame = data.loc[
                test_mask, ["village_id", "week_start", TARGET]
            ].copy()
            frame["fold"] = fold_name
            frame["model"] = model_name
            frame["actual"] = y_test.to_numpy()
            frame["predicted"] = np.argmax(probabilities, axis=1)
            frame[["p_low", "p_medium", "p_high"]] = probabilities
            prediction_frames.append(frame)

    metrics_df = pd.DataFrame(metrics_rows)
    metrics_df.to_csv(OUT / "model_comparison_metrics.csv", index=False)
    pd.concat(prediction_frames, ignore_index=True).to_csv(
        OUT / "model_comparison_predictions.csv", index=False
    )

    ranking = (
        metrics_df.groupby("model")
        .agg(
            mean_macro_f1=("macro_f1", "mean"),
            mean_balanced_accuracy=("balanced_accuracy", "mean"),
            mean_log_loss=("log_loss", "mean"),
        )
        .sort_values(
            ["mean_macro_f1", "mean_balanced_accuracy", "mean_log_loss"],
            ascending=[False, False, True],
        )
    )
    ranking.to_csv(OUT / "model_ranking.csv")
    selected_model = ranking.index[0]
    print("\nChronological model comparison:\n", ranking.round(4))
    print("\nSelected model:", selected_model)

    # Fit the deployment bundle only after evaluation, using all labelled
    # historical records. Holdout metrics above remain the evaluation results.
    final_pipeline = make_pipeline(make_models()[selected_model])
    final_pipeline.fit(
        X, y,
        model__sample_weight=compute_sample_weight(
            class_weight="balanced", y=y
        ),
    )
    bundle = {
        "pipeline": final_pipeline,
        "feature_names": FEATURES,
        "source_type_mapping": source_map,
        "class_mapping": LABELS,
        "class_names": CLASS_NAMES,
        "selected_model": selected_model,
        "target": TARGET,
        "schema_version": "2.0.0",
        "training_data_note": "Synthetic sandbox only; not real-world validated.",
    }
    joblib.dump(bundle, OUT / "waterborne_risk_model_bundle.joblib")

    # Transparent global importance from a separately fitted 2025 training fold.
    train_2025 = data["week_start"] < (
        pd.Timestamp("2025-01-01") - pd.Timedelta(days=14)
    )
    test_2025 = data["week_start"].between(
        pd.Timestamp("2025-01-01"),
        pd.Timestamp("2026-01-01"),
        inclusive="left",
    )
    importance_model = make_pipeline(make_models()[selected_model])
    importance_model.fit(
        X.loc[train_2025], y.loc[train_2025],
        model__sample_weight=compute_sample_weight(
            class_weight="balanced", y=y.loc[train_2025]
        ),
    )
    importance = permutation_importance(
        importance_model, X.loc[test_2025], y.loc[test_2025],
        scoring="f1_macro", n_repeats=5, random_state=42, n_jobs=-1,
    )
    pd.DataFrame({
        "feature": FEATURES,
        "importance_mean": importance.importances_mean,
        "importance_std": importance.importances_std,
    }).sort_values("importance_mean", ascending=False).to_csv(
        OUT / "permutation_feature_importance_2025.csv", index=False
    )

    with open(OUT / "model_metadata.json", "w", encoding="utf-8") as handle:
        json.dump({
            "selected_model": selected_model,
            "feature_count": len(FEATURES),
            "feature_names": FEATURES,
            "source_type_mapping": source_map,
            "class_mapping": LABELS,
            "evaluation_folds": ["2024", "2025"],
            "purge_days": 14,
            "raw_dataset_rows": int(len(raw)),
            "model_ready_rows": int(len(data)),
            "synthetic_data_warning": True,
        }, handle, indent=2)

    print("\nSaved all outputs under:", OUT.resolve())
    print("Main model: artifacts/waterborne_risk_model_bundle.joblib")
    print("Evaluation: artifacts/model_comparison_metrics.csv")
    print("Predictions: artifacts/model_comparison_predictions.csv")
    print("Feature ranking: artifacts/permutation_feature_importance_2025.csv")


if __name__ == "__main__":
    main()
