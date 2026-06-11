from fastapi import APIRouter, HTTPException
import pandas as pd
import joblib
from pathlib import Path
import math
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from app.core.preprocessing import build_preprocessor, perform_dataset_operations
from app.core.model_factory import get_model
from app.core.evaluator import evaluate

router = APIRouter(prefix="/train")

APP_DIR = Path(__file__).resolve().parents[1]
MODEL_DIR = APP_DIR / "storage" / "models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

@router.post("/")
def train_model(payload: dict):
    csv_path = payload.get("csv_path")
    target = payload.get("target")
    model_name = payload.get("model")
    problem_type = payload.get("type")

    if not csv_path:
        raise HTTPException(status_code=400, detail="Missing csv_path")

    csv_path = Path(csv_path)
    if not csv_path.exists():
        raise HTTPException(status_code=400, detail="CSV file not found")

    if not target or not problem_type:
        raise HTTPException(status_code=400, detail="Missing required fields")

    if not model_name:
        model_name = "logistic" if problem_type == "classification" else "linear"

    try:
        df = pd.read_csv(csv_path)
    except Exception:
        raise HTTPException(status_code=400, detail="Unable to read CSV file")

    if target not in df.columns:
        raise HTTPException(status_code=400, detail="Target column not found in CSV")

    df, preprocessing_report = perform_dataset_operations(df, target)

    X = df.drop(columns=[target])
    y = df[target]

    # Most sklearn estimators do not accept missing target values.
    rows_before_target_cleanup = int(len(y))
    valid_target_mask = y.notna()
    X = X.loc[valid_target_mask]
    y = y.loc[valid_target_mask]
    preprocessing_report["rows_removed_missing_target"] = (
        rows_before_target_cleanup - int(len(y))
    )

    if y.empty:
        raise HTTPException(
            status_code=400,
            detail=f"Target column '{target}' contains only missing values"
        )

    if X.empty:
        raise HTTPException(status_code=400, detail="No feature columns found")

    if len(X) < 2:
        raise HTTPException(
            status_code=400,
            detail="Not enough rows to train after removing missing target values"
        )

    if problem_type == "classification" and y.nunique(dropna=True) < 2:
        raise HTTPException(
            status_code=400,
            detail="Classification requires at least two target classes"
        )

    if problem_type == "classification":
        class_counts = y.value_counts(dropna=True)
        min_class_count = int(class_counts.min())
        if min_class_count < 2:
            raise HTTPException(
                status_code=400,
                detail="Each class must have at least 2 samples for train/test split"
            )

    num_cols = X.select_dtypes(include="number").columns.tolist()
    cat_cols = X.select_dtypes(exclude="number").columns.tolist()

    preprocessing_report["feature_columns"] = X.columns.tolist()
    preprocessing_report["numeric_feature_columns"] = num_cols
    preprocessing_report["categorical_feature_columns"] = cat_cols

    preprocessor = build_preprocessor(num_cols, cat_cols)
    try:
        model = get_model(model_name, problem_type)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    pipeline = Pipeline([
        ("preprocess", preprocessor),
        ("model", model)
    ])

    try:
        if problem_type == "classification":
            n_samples = len(X)
            n_classes = int(y.nunique(dropna=True))
            test_size = max(math.ceil(n_samples * 0.2), n_classes)
            if test_size >= n_samples:
                test_size = n_samples - 1
            X_train, X_test, y_train, y_test = train_test_split(
                X, y, test_size=test_size, random_state=42, stratify=y
            )
        else:
            X_train, X_test, y_train, y_test = train_test_split(
                X, y, test_size=0.2, random_state=42
            )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Train/test split failed: {exc}")

    try:
        pipeline.fit(X_train, y_train)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Training failed: {exc}")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Unexpected training error: {exc}")

    try:
        metrics = evaluate(pipeline, X_test, y_test, problem_type)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Evaluation failed: {exc}")

    model_path = MODEL_DIR / f"{model_name}.pkl"
    try:
        joblib.dump(pipeline, model_path)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save model: {exc}")

    return {
        "message": "Model trained successfully",
        "final_result": {
            "problem_type": problem_type,
            "selected_model": model_name,
            "target_column": target
        },
        "preprocessing": preprocessing_report,
        "model_path": str(model_path),
        "metrics": metrics
    }
