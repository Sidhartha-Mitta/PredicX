from fastapi import APIRouter, HTTPException
import joblib
import pandas as pd
from pathlib import Path
import numpy as np

router = APIRouter(prefix="/predict")

APP_DIR = Path(__file__).resolve().parents[1]
MODEL_DIR = APP_DIR / "storage" / "models"

def _to_native(value):
    if isinstance(value, np.generic):
        return value.item()
    return value

@router.post("/")
def predict(model_name: str, input_data: dict):
    if not input_data:
        raise HTTPException(status_code=400, detail="input_data cannot be empty")

    model_path = MODEL_DIR / f"{model_name}.pkl"
    if not model_path.exists():
        raise HTTPException(status_code=404, detail=f"Model '{model_name}' not found")

    try:
        model = joblib.load(model_path)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to load model: {exc}")
    df = pd.DataFrame([input_data])
    try:
        prediction = model.predict(df)[0]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Prediction failed: {exc}")

    return {"prediction": _to_native(prediction)}
