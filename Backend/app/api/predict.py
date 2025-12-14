from fastapi import APIRouter
import joblib
import pandas as pd

router = APIRouter(prefix="/predict")

@router.post("/")
def predict(model_name: str, input_data: dict):
    model = joblib.load(f"app/storage/models/{model_name}.pkl")
    df = pd.DataFrame([input_data])
    prediction = model.predict(df)[0]

    return {"prediction": int(prediction)}
