from fastapi import APIRouter, UploadFile, File, HTTPException
import pandas as pd
import os
import uuid

router = APIRouter(prefix="/upload")

UPLOAD_DIR = "app/storage/data"
os.makedirs(UPLOAD_DIR, exist_ok=True)

@router.post("/")
def upload_csv(file: UploadFile = File(...)):
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are allowed")

    file_name = f"{uuid.uuid4()}.csv"
    file_path = os.path.join(UPLOAD_DIR, file_name)

    with open(file_path, "wb") as f:
        f.write(file.file.read())

    try:
        df = pd.read_csv(file_path)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid CSV file")

    return {
        "message": "File uploaded successfully",
        "csv_path": file_path,
        "columns": df.columns.tolist(),
        "rows": df.shape[0],
        "numeric_columns": df.select_dtypes(include="number").columns.tolist(),
        "categorical_columns": df.select_dtypes(exclude="number").columns.tolist()
    }
