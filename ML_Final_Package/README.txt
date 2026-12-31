
PROJECT:
An ML-Based Geospatial Early Warning System
for Water-Borne Disease Risk Assessment in Rural Areas.

MODEL:
Selected classifier: XGBoost
Classes: Low, Medium, High
Original engineered features: 32
Transformed features: 38

CONTENTS:
training/           Model training script
model/              Saved trained model bundle
evaluation/         Model comparison and evaluation
explainability/     SHAP visualizations and importance
inference/          Standalone inference script
inference_outputs/  Predictions, SHAP and metadata
dataset/            Historical and synthetic test inputs

IMPORTANT:
The dataset is synthetic.
The 15 December 2025 inference observations were
created by copying the previous week's observations.
These results verify pipeline execution only.
They are not real-world forecasts or validation.

Do not claim real-world predictive accuracy.


============================================================
GEOSPATIAL AND SPATIOTEMPORAL ANALYSIS
============================================================

Geospatial:
- Interactive tile-free village risk map.
- Village-level geospatial predictions.
- District-wise risk summary.
- Water-source-wise risk summary.

Spatiotemporal:
- Weekly historical risk trends.
- Village-level temporal risk changes.
- Nearby-village risk comparisons.
- Shared water-source risk analysis.
- Exploratory early-warning indicators.
- Global Moran's I permutation test.

Spatial autocorrelation result:
- Villages: 60
- Neighborhood radius: 25 km
- Moran's I: 0.044085
- Expected Moran's I: -0.016949
- Permutation p-value: 0.582
- Interpretation: No statistically significant spatial autocorrelation detected.

IMPORTANT DATA LIMITATION:
The current dataset, coordinates and resulting predictions are synthetic.
These outputs demonstrate the proposed analytical workflow and do not
establish real-world disease incidence, transmission or outbreak risk.
