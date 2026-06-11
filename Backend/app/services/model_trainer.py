from __future__ import annotations

import uuid
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.svm import SVC, SVR

from app.services.evaluator import evaluate_classification, evaluate_regression, maybe_binary_roc

BASE_DIR = Path(__file__).resolve().parents[1]
SAVED_MODEL_DIR = BASE_DIR / "models" / "saved_models"
SAVED_MODEL_DIR.mkdir(parents=True, exist_ok=True)


def create_model_candidates(problem_type: str) -> dict[str, object]:
    if problem_type == "classification":
        return {
            "LogisticRegression": LogisticRegression(max_iter=1500),
            "RandomForestClassifier": RandomForestClassifier(n_estimators=300, random_state=42),
            "SVC": SVC(probability=True),
        }

    return {
        "LinearRegression": LinearRegression(),
        "RandomForestRegressor": RandomForestRegressor(n_estimators=300, random_state=42),
        "SVR": SVR(),
    }


def _feature_importance(model, feature_names: list[str]) -> list[dict]:
    if hasattr(model, "feature_importances_"):
        values = model.feature_importances_
        return [
            {"feature": feature_names[idx], "importance": float(val)}
            for idx, val in enumerate(values[: min(len(values), 20)])
        ]

    if hasattr(model, "coef_"):
        coef = model.coef_
        if hasattr(coef, "ndim") and coef.ndim > 1:
            coef = np.mean(np.abs(coef), axis=0)
        return [
            {"feature": feature_names[idx], "importance": float(abs(val))}
            for idx, val in enumerate(coef[: min(len(coef), 20)])
        ]

    return []


def _extract_feature_names(preprocessor, original_feature_columns: list[str]) -> list[str]:
    try:
        return list(preprocessor.get_feature_names_out())
    except Exception:
        return original_feature_columns


def _save_bundle(model_name: str, problem_type: str, target_column: str, feature_columns: list[str], preprocessor, model, metrics: dict) -> tuple[str, Path]:
    model_id = str(uuid.uuid4())
    model_path = SAVED_MODEL_DIR / f"{model_id}.joblib"
    payload = {
        "model_id": model_id,
        "model_name": model_name,
        "problem_type": problem_type,
        "target_column": target_column,
        "feature_columns": feature_columns,
        "preprocessor": preprocessor,
        "model": model,
        "metrics": metrics,
    }
    joblib.dump(payload, model_path)
    return model_id, model_path


def train_and_evaluate_models(
    models: dict[str, object], prepared: dict, problem_type: str, target_column: str
) -> list[dict]:
    X_train = prepared["X_train"]
    X_test = prepared["X_test"]
    y_train = prepared["y_train"]
    y_test = prepared["y_test"]
    preprocessor = prepared["preprocessor"]
    feature_columns = prepared["feature_columns"]

    model_results = []

    for model_name, model in models.items():
        estimator = clone(model)
        model_pipeline = Pipeline(
            steps=[
                ("preprocessor", clone(preprocessor)),
                ("model", estimator),
            ]
        )

        model_pipeline.fit(X_train, y_train)
        y_pred = model_pipeline.predict(X_test)

        if problem_type == "classification":
            metrics = evaluate_classification(y_test, y_pred)

            y_score = None
            if hasattr(model_pipeline, "predict_proba"):
                try:
                    y_score = model_pipeline.predict_proba(X_test)[:, 1]
                except Exception:
                    y_score = None
            elif hasattr(model_pipeline, "decision_function"):
                try:
                    y_score = model_pipeline.decision_function(X_test)
                except Exception:
                    y_score = None

            roc_data = maybe_binary_roc(y_test, y_score)
            if roc_data:
                metrics["roc_curve"] = roc_data
        else:
            metrics = evaluate_regression(y_test, y_pred)

        model_id, saved_path = _save_bundle(
            model_name=model_name,
            problem_type=problem_type,
            target_column=target_column,
            feature_columns=feature_columns,
            preprocessor=model_pipeline.named_steps["preprocessor"],
            model=model_pipeline.named_steps["model"],
            metrics=metrics,
        )

        extracted_names = _extract_feature_names(model_pipeline.named_steps["preprocessor"], feature_columns)
        importance = _feature_importance(model_pipeline.named_steps["model"], extracted_names)

        model_results.append(
            {
                "model_id": model_id,
                "saved_path": str(saved_path),
                "model_name": model_name,
                "metric_values": metrics,
                "feature_importance": importance,
            }
        )

    return model_results


def choose_best_model(model_results: list[dict], problem_type: str) -> dict:
    if not model_results:
        raise ValueError("No model results to compare")

    if problem_type == "classification":
        scored = sorted(
            model_results,
            key=lambda m: (
                m["metric_values"].get("f1", 0.0),
                m["metric_values"].get("accuracy", 0.0),
            ),
            reverse=True,
        )
    else:
        scored = sorted(
            model_results,
            key=lambda m: (
                m["metric_values"].get("r2", float("-inf")),
                -m["metric_values"].get("rmse", float("inf")),
                -m["metric_values"].get("mae", float("inf")),
            ),
            reverse=True,
        )

    best = scored[0]
    return {
        **best,
        "visualizations": {
            "feature_importance": best.get("feature_importance", []),
            "confusion_matrix": best["metric_values"].get("confusion_matrix"),
            "roc_curve": best["metric_values"].get("roc_curve"),
        },
    }


def load_model_bundle(model_path: Path) -> dict:
    bundle = joblib.load(model_path)
    if not isinstance(bundle, dict):
        raise ValueError("Saved model bundle is invalid")
    return bundle


def run_prediction(bundle: dict, input_data: dict) -> object:
    feature_columns = bundle.get("feature_columns", [])
    if not feature_columns:
        raise ValueError("Model bundle missing feature columns")

    missing = [col for col in feature_columns if col not in input_data]
    if missing:
        raise ValueError(f"Missing required input fields: {', '.join(missing)}")

    row = {col: input_data.get(col) for col in feature_columns}
    df = pd.DataFrame([row])

    preprocessor = bundle.get("preprocessor")
    model = bundle.get("model")
    if preprocessor is None or model is None:
        raise ValueError("Model bundle is missing model/preprocessor")

    X = preprocessor.transform(df)
    prediction = model.predict(X)[0]

    if isinstance(prediction, (np.generic,)):
        return prediction.item()
    return prediction
