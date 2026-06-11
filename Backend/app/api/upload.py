from fastapi import APIRouter, UploadFile, File, HTTPException
import pandas as pd
from pathlib import Path
import uuid

router = APIRouter(prefix="/upload")

APP_DIR = Path(__file__).resolve().parents[1]
UPLOAD_DIR = APP_DIR / "storage" / "data"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

@router.post("/")
def upload_csv(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are allowed")

    file_path = UPLOAD_DIR / f"{uuid.uuid4()}.csv"

    try:
        with open(file_path, "wb") as f:
            f.write(file.file.read())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save upload: {exc}")

    try:
        df = pd.read_csv(file_path)
    except Exception:
        file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Invalid CSV file")

    return {
        "message": "File uploaded successfully",
        "csv_path": str(file_path),
        "columns": df.columns.tolist(),
        "rows": df.shape[0],
        "numeric_columns": df.select_dtypes(include="number").columns.tolist(),
        "categorical_columns": df.select_dtypes(exclude="number").columns.tolist()
    }
