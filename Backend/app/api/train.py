from fastapi import APIRouter, HTTPException
import pandas as pd
import os
import joblib
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from app.core.preprocessing import build_preprocessor
from app.core.model_factory import get_model
from app.core.evaluator import evaluate

router = APIRouter(prefix="/train")

MODEL_DIR = "app/storage/models"
os.makedirs(MODEL_DIR, exist_ok=True)

@router.post("/")
def train_model(payload: dict):
    csv_path = payload.get("csv_path")
    target = payload.get("target")
    model_name = payload.get("model")
    problem_type = payload.get("type")

    if not csv_path or not os.path.exists(csv_path):
        raise HTTPException(status_code=400, detail="CSV file not found")

    if not target or not model_name or not problem_type:
        raise HTTPException(status_code=400, detail="Missing required fields")

    try:
        df = pd.read_csv(csv_path)
    except Exception:
        raise HTTPException(status_code=400, detail="Unable to read CSV file")

    if target not in df.columns:
        raise HTTPException(status_code=400, detail="Target column not found in CSV")

    X = df.drop(columns=[target])
    y = df[target]

    if X.empty:
        raise HTTPException(status_code=400, detail="No feature columns found")

    num_cols = X.select_dtypes(include="number").columns.tolist()
    cat_cols = X.select_dtypes(exclude="number").columns.tolist()

    preprocessor = build_preprocessor(num_cols, cat_cols)
    model = get_model(model_name, problem_type)

    pipeline = Pipeline([
        ("preprocess", preprocessor),
        ("model", model)
    ])

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    pipeline.fit(X_train, y_train)

    metrics = evaluate(pipeline, X_test, y_test, problem_type)

    model_path = os.path.join(MODEL_DIR, f"{model_name}.pkl")
    joblib.dump(pipeline, model_path)

    return {
        "message": "Model trained successfully",
        "model_path": model_path,
        "metrics": metrics
    }
