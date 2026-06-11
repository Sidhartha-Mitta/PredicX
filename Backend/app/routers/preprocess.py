from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Dict, Any, List, Union
from pathlib import Path
import pandas as pd
import uuid

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import User, Dataset
from app.services.preprocessing import recommend_pipeline_config, apply_pipeline_config

router = APIRouter(prefix="/preprocess", tags=["preprocess"])

class RecommendRequest(BaseModel):
    dataset_id: Union[str, uuid.UUID]
    target_column: str

class ApplyRequest(BaseModel):
    dataset_id: Union[str, uuid.UUID]
    target_column: str
    pipeline_config: Dict[str, Any]

@router.post("/recommend")
def recommend_preprocessing(
    payload: RecommendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    dataset = db.query(Dataset).filter(Dataset.id == payload.dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
        
    csv_path = Path(dataset.file_path)
    if not csv_path.exists():
        raise HTTPException(status_code=404, detail="CSV file not found in storage")
        
    try:
        df = pd.read_csv(csv_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read CSV: {e}")
        
    try:
        recommendations = recommend_pipeline_config(df, payload.target_column)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
        
    return recommendations

@router.post("/apply")
def apply_preprocessing(
    payload: ApplyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    dataset = db.query(Dataset).filter(Dataset.id == payload.dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
        
    csv_path = Path(dataset.file_path)
    if not csv_path.exists():
        raise HTTPException(status_code=404, detail="CSV file not found in storage")
        
    try:
        df = pd.read_csv(csv_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read CSV: {e}")
        
    try:
        result = apply_pipeline_config(df, payload.target_column, payload.pipeline_config, current_user.id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
        
    return result
