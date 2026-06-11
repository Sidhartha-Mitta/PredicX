import uuid
import re
from pathlib import Path
import pandas as pd
import numpy as np
import subprocess
import requests
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, HttpUrl, Field
from typing import List, Dict, Any, Optional, Union
from datetime import datetime

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import User, Dataset

router = APIRouter(prefix="/datasets", tags=["datasets"])

BASE_DIR = Path(__file__).resolve().parents[2]

def add_to_dvc(file_path: str):
    try:
        # Run python -m dvc add <file_path>
        result = subprocess.run(
            ["python", "-m", "dvc", "add", file_path],
            capture_output=True,
            text=True,
            check=True
        )
        print(f"DVC successfully tracked: {file_path}")
        print(result.stdout)
        return True
    except Exception as e:
        print(f"Warning: DVC add failed for {file_path}: {e}")
        if hasattr(e, 'stderr') and e.stderr:
            print(f"DVC Stderr: {e.stderr}")
        return False


# Types detection helper
def analyze_dataframe(df: pd.DataFrame):
    columns_info = {}
    stats_info = {}
    
    row_count = int(df.shape[0])
    column_count = int(df.shape[1])
    
    for col in df.columns:
        series = df[col]
        total_count = len(series)
        null_count = int(series.isnull().sum())
        null_pct = float((null_count / total_count) * 100) if total_count > 0 else 0.0
        
        non_null_series = series.dropna()
        unique_count = int(non_null_series.nunique())
        
        detected_type = "categorical"
        
        is_bool_dtype = pd.api.types.is_bool_dtype(series)
        
        # Check if unique values are a subset of standard boolean indicators
        bool_match_indicators = {
            True, False, 1, 0, 0.0, 1.0,
            'true', 'false', 'yes', 'no', 'y', 'n', 't', 'f', '1', '0'
        }
        unique_vals_set = set(non_null_series.unique())
        normalized_vals = set()
        for v in unique_vals_set:
            if isinstance(v, str):
                normalized_vals.add(v.strip().lower())
            else:
                normalized_vals.add(v)
                
        is_bool_values = len(normalized_vals) <= 2 and len(normalized_vals) > 0 and normalized_vals.issubset(bool_match_indicators)
        
        is_datetime_dtype = pd.api.types.is_datetime64_any_dtype(series)
        is_datetime_parseable = False
        if not is_datetime_dtype and series.dtype == 'object':
            try:
                sample_series = non_null_series.head(100)
                if len(sample_series) > 0:
                    first_val = str(sample_series.iloc[0])
                    # If it has date separators or letters but isn't just numeric
                    if any(char in first_val for char in ['-', '/', ':', ' ']) or first_val.replace('.', '', 1).isdigit() is False:
                        parsed = pd.to_datetime(sample_series, errors='coerce')
                        if parsed.notnull().sum() / len(sample_series) > 0.8:
                            is_datetime_parseable = True
            except Exception:
                pass
        
        # Detection rules
        if is_bool_dtype or (is_bool_values and not pd.api.types.is_numeric_dtype(series)):
            detected_type = "boolean"
        elif is_datetime_dtype or is_datetime_parseable:
            detected_type = "datetime"
        elif pd.api.types.is_numeric_dtype(series):
            if unique_count == 2 and set(non_null_series.unique()).issubset({0, 1, 0.0, 1.0}):
                detected_type = "boolean"
            else:
                detected_type = "numeric"
        elif series.dtype == 'object' or isinstance(series.dtype, pd.StringDtype):
            try:
                string_series = non_null_series.astype(str)
                word_counts = string_series.apply(lambda x: len(x.split()))
                avg_words = float(word_counts.mean()) if len(word_counts) > 0 else 0.0
            except Exception:
                avg_words = 0.0
            
            if avg_words > 5:
                detected_type = "text"
            elif unique_count < 50:
                detected_type = "categorical"
            else:
                detected_type = "high_cardinality"
        
        columns_info[col] = detected_type
        
        stats = {
            "type": detected_type,
            "null_count": null_count,
            "null_pct": null_pct,
            "unique_count": unique_count
        }
        
        if detected_type == "numeric":
            stats.update({
                "mean": float(non_null_series.mean()) if len(non_null_series) > 0 else 0.0,
                "std": float(non_null_series.std()) if len(non_null_series) > 1 else 0.0,
                "min": float(non_null_series.min()) if len(non_null_series) > 0 else 0.0,
                "max": float(non_null_series.max()) if len(non_null_series) > 0 else 0.0,
            })
        elif detected_type == "datetime":
            try:
                parsed_col = pd.to_datetime(series, errors='coerce')
                non_null_dates = parsed_col.dropna()
                if len(non_null_dates) > 0:
                    stats.update({
                        "min_date": str(non_null_dates.min()),
                        "max_date": str(non_null_dates.max()),
                    })
                else:
                    stats.update({
                        "min_date": "N/A",
                        "max_date": "N/A"
                    })
            except Exception:
                stats.update({
                    "min_date": "Error",
                    "max_date": "Error"
                })
        elif detected_type == "text":
            try:
                string_lengths = non_null_series.astype(str).apply(len)
                stats.update({
                    "avg_length": float(string_lengths.mean()) if len(string_lengths) > 0 else 0.0
                })
            except Exception:
                stats.update({
                    "avg_length": 0.0
                })
        else: # categorical, high_cardinality, boolean
            try:
                value_counts = non_null_series.value_counts().head(5)
                top_values = {str(k): int(v) for k, v in value_counts.items()}
                stats.update({
                    "top_values": top_values
                })
            except Exception:
                stats.update({
                    "top_values": {}
                })
                
        stats_info[col] = stats
        
    return columns_info, stats_info, row_count, column_count


class GithubRequestSchema(BaseModel):
    url: str = Field(..., description="HTTPS URL of the github CSV file")

class DatasetListItemSchema(BaseModel):
    id: Union[str, uuid.UUID]
    name: str
    source: str
    row_count: int
    column_count: int
    created_at: datetime

    class Config:
        from_attributes = True

class DatasetDetailsSchema(BaseModel):
    dataset_id: Union[str, uuid.UUID]
    name: str
    source: str
    github_url: Optional[str]
    row_count: int
    column_count: int
    columns: Dict[str, str]
    stats: Dict[str, Any]
    preview: List[Dict[str, Any]]
    created_at: datetime


@router.post("/upload", response_model=DatasetDetailsSchema)
def upload_dataset(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are allowed")

    # Scoped storage path
    user_dataset_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "datasets"
    user_dataset_dir.mkdir(parents=True, exist_ok=True)
    
    file_uuid = str(uuid.uuid4())
    saved_path = user_dataset_dir / f"{file_uuid}.csv"

    # Save multipart file
    try:
        with open(saved_path, "wb") as handle:
            handle.write(file.file.read())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {exc}")

    # Track using DVC
    add_to_dvc(str(saved_path))

    # Read and analyze CSV
    try:
        df = pd.read_csv(saved_path)
    except Exception:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Invalid CSV file")

    columns_info, stats_info, row_count, column_count = analyze_dataframe(df)

    # Save to database
    columns_json = {
        "columns": columns_info,
        "stats": stats_info
    }
    
    db_dataset = Dataset(
        id=file_uuid,
        user_id=current_user.id,
        name=file.filename,
        file_path=str(saved_path),
        source="upload",
        row_count=row_count,
        column_count=column_count,
        columns_json=columns_json
    )
    
    db.add(db_dataset)
    db.commit()
    db.refresh(db_dataset)

    # Get first 10 rows for preview
    preview = df.head(10).fillna("").to_dict(orient="records")

    return DatasetDetailsSchema(
        dataset_id=db_dataset.id,
        name=db_dataset.name,
        source=db_dataset.source,
        github_url=db_dataset.github_url,
        row_count=db_dataset.row_count,
        column_count=db_dataset.column_count,
        columns=columns_info,
        stats=stats_info,
        preview=preview,
        created_at=db_dataset.created_at
    )


@router.post("/github", response_model=DatasetDetailsSchema)
def ingest_github_dataset(
    payload: GithubRequestSchema,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    url = payload.url
    
    # Check url formatting
    if "github.com" in url and "/blob/" in url:
        url = url.replace("github.com", "raw.githubusercontent.com").replace("/blob/", "/")
    
    try:
        response = requests.get(url, timeout=30)
        if response.status_code != 200:
            raise HTTPException(status_code=400, detail="Failed to download CSV from GitHub. Check URL.")
    except requests.RequestException as e:
        raise HTTPException(status_code=400, detail=f"GitHub request error: {e}")

    # Scoped storage path
    user_dataset_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "datasets"
    user_dataset_dir.mkdir(parents=True, exist_ok=True)
    
    file_uuid = str(uuid.uuid4())
    saved_path = user_dataset_dir / f"{file_uuid}.csv"

    # Save downloaded file
    try:
        with open(saved_path, "wb") as handle:
            handle.write(response.content)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save github file: {exc}")

    # Track using DVC
    add_to_dvc(str(saved_path))

    # Read and analyze CSV
    try:
        df = pd.read_csv(saved_path)
    except Exception:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Downloaded file is not a valid CSV")

    columns_info, stats_info, row_count, column_count = analyze_dataframe(df)

    # Determine a name from the URL
    name_match = re.search(r"/([^/]+\.csv)$", payload.url, re.IGNORECASE)
    filename = name_match.group(1) if name_match else "github_dataset.csv"

    # Save to database
    columns_json = {
        "columns": columns_info,
        "stats": stats_info
    }
    
    db_dataset = Dataset(
        id=file_uuid,
        user_id=current_user.id,
        name=filename,
        file_path=str(saved_path),
        source="github",
        github_url=payload.url,
        row_count=row_count,
        column_count=column_count,
        columns_json=columns_json
    )
    
    db.add(db_dataset)
    db.commit()
    db.refresh(db_dataset)

    preview = df.head(10).fillna("").to_dict(orient="records")

    return DatasetDetailsSchema(
        dataset_id=db_dataset.id,
        name=db_dataset.name,
        source=db_dataset.source,
        github_url=db_dataset.github_url,
        row_count=db_dataset.row_count,
        column_count=db_dataset.column_count,
        columns=columns_info,
        stats=stats_info,
        preview=preview,
        created_at=db_dataset.created_at
    )


@router.get("", response_model=List[DatasetListItemSchema])
def list_datasets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    datasets = db.query(Dataset).filter(Dataset.user_id == current_user.id).order_by(Dataset.created_at.desc()).all()
    return datasets


@router.get("/{dataset_id}", response_model=DatasetDetailsSchema)
def get_dataset(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")

    # Read preview from local file path
    csv_path = Path(dataset.file_path)
    if not csv_path.exists():
        raise HTTPException(status_code=404, detail="Local CSV storage file not found")
        
    try:
        df = pd.read_csv(csv_path)
        preview = df.head(10).fillna("").to_dict(orient="records")
    except Exception:
        raise HTTPException(status_code=500, detail="Failed to load dataset preview")

    # Extract schema and stats from columns_json
    columns_info = dataset.columns_json.get("columns", {})
    stats_info = dataset.columns_json.get("stats", {})

    return DatasetDetailsSchema(
        dataset_id=dataset.id,
        name=dataset.name,
        source=dataset.source,
        github_url=dataset.github_url,
        row_count=dataset.row_count,
        column_count=dataset.column_count,
        columns=columns_info,
        stats=stats_info,
        preview=preview,
        created_at=dataset.created_at
    )


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")

    # Delete local file
    csv_path = Path(dataset.file_path)
    if csv_path.exists():
        try:
            csv_path.unlink()
        except Exception as e:
            print(f"Warning: Failed to delete file {csv_path}: {e}")

    db.delete(dataset)
    db.commit()

    return {"detail": "Dataset deleted successfully"}
