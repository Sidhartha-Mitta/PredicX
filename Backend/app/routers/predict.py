import uuid
import os
from pathlib import Path
import pandas as pd
import numpy as np
import joblib
import scipy.stats

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional, Union
from datetime import datetime

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import User, Model, Run, Experiment, Dataset

router = APIRouter(prefix="/predict", tags=["predict"])

BASE_DIR = Path(__file__).resolve().parents[2]

# Input schemas
class PredictRequestSchema(BaseModel):
    input_data: Any # Can be a single dict or list of dicts

# Response schemas
class ModelListItemSchema(BaseModel):
    id: int
    model_name: str
    is_best: bool
    promoted_to_production: bool
    created_at: datetime
    run_id: int
    experiment_name: str
    problem_type: str
    target_column: str
    metrics: Any
    dataset_id: Union[str, uuid.UUID]
    features: List[str]

    class Config:
        from_attributes = True

# Drift Helper functions
def calculate_psi(base_probs, target_probs):
    base_probs = np.array(base_probs)
    target_probs = np.array(target_probs)
    
    # Add epsilon to prevent division by zero or log(0)
    base_probs = np.where(base_probs == 0, 1e-4, base_probs)
    target_probs = np.where(target_probs == 0, 1e-4, target_probs)
    
    # Re-normalize
    base_probs = base_probs / base_probs.sum()
    target_probs = target_probs / target_probs.sum()
    
    psi = np.sum((target_probs - base_probs) * np.log(target_probs / base_probs))
    return float(psi)

def analyze_numeric_drift(base_vals, target_vals):
    from scipy.stats import ks_2samp
    ks_stat, p_val = ks_2samp(base_vals, target_vals)
    
    # Compute bins using baseline deciles
    percentiles = np.percentile(base_vals, np.linspace(0, 100, 11))
    bins = np.unique(percentiles)
    if len(bins) < 2:
        bins = np.linspace(base_vals.min() - 1e-3, base_vals.max() + 1e-3, 11)
        
    # Bin counts
    base_counts, _ = np.histogram(base_vals, bins=bins)
    target_counts, _ = np.histogram(target_vals, bins=bins)
    
    base_probs = base_counts / len(base_vals)
    target_probs = target_counts / len(target_vals)
    
    psi = calculate_psi(base_probs, target_probs)
    
    dist_chart = []
    for i in range(len(bins) - 1):
        bin_label = f"{bins[i]:.2f} - {bins[i+1]:.2f}"
        dist_chart.append({
            "name": bin_label,
            "baseline": float(base_probs[i]),
            "target": float(target_probs[i])
        })
        
    return {
        "drift_detected": bool(p_val < 0.05 or psi >= 0.25),
        "p_value": float(p_val),
        "drift_score": float(psi),
        "stat_metric": "PSI & KS",
        "psi": float(psi),
        "ks_stat": float(ks_stat),
        "distribution": dist_chart
    }

def analyze_categorical_drift(base_vals, target_vals):
    from scipy.stats import chi2_contingency
    
    # Aligned union of categories
    categories = sorted(list(set(base_vals).union(set(target_vals))))
    
    base_counts = base_vals.value_counts().reindex(categories, fill_value=0)
    target_counts = target_vals.value_counts().reindex(categories, fill_value=0)
    
    base_probs = (base_counts / len(base_vals)).values
    target_probs = (target_counts / len(target_vals)).values
    
    psi = calculate_psi(base_probs, target_probs)
    
    # Chi-square test
    obs = np.array([base_counts.values, target_counts.values])
    p_val = 1.0
    chi2_stat = 0.0
    if len(categories) > 1 and base_vals.nunique() > 1 and target_vals.nunique() > 1:
        try:
            obs_adj = obs + 0.5
            chi2_stat, p_val, _, _ = chi2_contingency(obs_adj)
        except Exception:
            p_val = 1.0
            
    dist_chart = []
    for i, cat in enumerate(categories):
        dist_chart.append({
            "name": str(cat),
            "baseline": float(base_probs[i]),
            "target": float(target_probs[i])
        })
        
    return {
        "drift_detected": bool(psi >= 0.25 or p_val < 0.05),
        "p_value": float(p_val),
        "drift_score": float(psi),
        "stat_metric": "PSI & Chi2",
        "psi": float(psi),
        "chi2_stat": float(chi2_stat),
        "distribution": dist_chart
    }


@router.get("/models", response_model=List[ModelListItemSchema])
def list_user_models(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    models = (
        db.query(Model)
        .filter(Model.user_id == current_user.id)
        .order_by(Model.created_at.desc())
        .all()
    )
    
    results = []
    for m in models:
        run = db.query(Run).filter(Run.id == m.run_id).first()
        if not run:
            continue
        exp = db.query(Experiment).filter(Experiment.id == run.experiment_id).first()
        if not exp:
            continue
            
        pipeline_id = run.params_json.get("pipeline_id")
        pipeline_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "pipelines"
        pipeline_path = pipeline_dir / f"{pipeline_id}.joblib"
        features = []
        if pipeline_path.exists():
            try:
                pipeline_bundle = joblib.load(pipeline_path)
                features = pipeline_bundle.get("original_features", [])
            except Exception:
                pass
        
        # Fallback if joblib unpickling failed or pipeline missing
        if not features:
            try:
                dataset_rec = db.query(Dataset).filter(Dataset.id == exp.dataset_id).first()
                if dataset_rec and dataset_rec.columns_json:
                    cols_dict = dataset_rec.columns_json.get("columns", {})
                    features = [col for col in cols_dict.keys() if col != exp.target_column]
            except Exception:
                pass

        results.append({
            "id": m.id,
            "model_name": m.model_name,
            "is_best": m.is_best,
            "promoted_to_production": m.promoted_to_production,
            "created_at": m.created_at,
            "run_id": m.run_id,
            "experiment_name": exp.name,
            "problem_type": exp.problem_type,
            "target_column": exp.target_column,
            "metrics": run.metrics_json,
            "dataset_id": exp.dataset_id,
            "features": features
        })
        
    return results


@router.post("/{model_id}")
def run_realtime_prediction(
    model_id: int,
    payload: PredictRequestSchema,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Fetch model record
    db_model = db.query(Model).filter(Model.id == model_id, Model.user_id == current_user.id).first()
    if not db_model:
        raise HTTPException(status_code=404, detail="Model not found")
        
    run = db.query(Run).filter(Run.id == db_model.run_id).first()
    exp = db.query(Experiment).filter(Experiment.id == run.experiment_id).first()
    
    # Load model path
    model_path = Path(db_model.model_path)
    if not model_path.exists():
        raise HTTPException(status_code=404, detail="Model storage file missing")
        
    try:
        bundle = joblib.load(model_path)
        model = bundle["model"]
        preprocessor = bundle["preprocessor"]
        target_encoder = bundle["target_encoder"]
        problem_type = bundle["problem_type"]
        target_column = bundle["target_column"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load model bundle: {e}")
        
    # Get original features from pipeline bundle
    pipeline_id = run.params_json.get("pipeline_id")
    pipeline_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "pipelines"
    pipeline_path = pipeline_dir / f"{pipeline_id}.joblib"
    if not pipeline_path.exists():
        raise HTTPException(status_code=404, detail="Preprocessing pipeline bundle missing")
        
    try:
        pipeline_bundle = joblib.load(pipeline_path)
        original_features = pipeline_bundle["original_features"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read pipeline bundle: {e}")
        
    # Handle single or batch records inputs
    input_data = payload.input_data
    if isinstance(input_data, dict):
        records = [input_data]
        is_single = True
    elif isinstance(input_data, list):
        records = input_data
        is_single = False
    else:
        raise HTTPException(status_code=400, detail="input_data must be a dictionary or list of dictionaries")
        
    # Validate features presence
    for r in records:
        missing = [col for col in original_features if col not in r]
        if missing:
            raise HTTPException(status_code=400, detail=f"Missing required fields: {', '.join(missing)}")
            
    # Assemble DataFrame
    df = pd.DataFrame(records)
    df = df[original_features]
    
    # Predict
    try:
        X_trans = preprocessor.transform(df)
        preds = model.predict(X_trans)
        
        probs = None
        if problem_type in ["classification", "binary_classification"] and hasattr(model, "predict_proba"):
            try:
                probs = model.predict_proba(X_trans).tolist()
            except Exception:
                pass
                
        decoded_preds = preds.tolist()
        if problem_type in ["classification", "binary_classification"] and target_encoder is not None:
            try:
                decoded_preds = target_encoder.inverse_transform(preds).tolist()
            except Exception:
                pass
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Prediction inference error: {e}")
        
    output_predictions = []
    for i in range(len(records)):
        item = {
            "prediction": decoded_preds[i],
            "raw_prediction": int(preds[i]) if hasattr(preds[i], "item") else preds[i]
        }
        if probs is not None:
            item["probabilities"] = probs[i]
        output_predictions.append(item)
        
    return {
        "predictions": output_predictions if not is_single else output_predictions[0],
        "model_name": db_model.model_name,
        "problem_type": problem_type,
        "target_column": target_column,
        "features": original_features
    }


@router.post("/{model_id}/bulk")
def run_bulk_prediction_and_drift(
    model_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are allowed for bulk prediction")
        
    # Fetch model record
    db_model = db.query(Model).filter(Model.id == model_id, Model.user_id == current_user.id).first()
    if not db_model:
        raise HTTPException(status_code=404, detail="Model not found")
        
    run = db.query(Run).filter(Run.id == db_model.run_id).first()
    exp = db.query(Experiment).filter(Experiment.id == run.experiment_id).first()
    
    # Load model bundle
    model_path = Path(db_model.model_path)
    if not model_path.exists():
        raise HTTPException(status_code=404, detail="Model storage file missing")
        
    try:
        bundle = joblib.load(model_path)
        model = bundle["model"]
        preprocessor = bundle["preprocessor"]
        target_encoder = bundle["target_encoder"]
        problem_type = bundle["problem_type"]
        target_column = bundle["target_column"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load model bundle: {e}")
        
    # Get original features from pipeline bundle
    pipeline_id = run.params_json.get("pipeline_id")
    pipeline_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "pipelines"
    pipeline_path = pipeline_dir / f"{pipeline_id}.joblib"
    if not pipeline_path.exists():
        raise HTTPException(status_code=404, detail="Preprocessing pipeline bundle missing")
        
    try:
        pipeline_bundle = joblib.load(pipeline_path)
        original_features = pipeline_bundle["original_features"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read pipeline bundle: {e}")
        
    # Load user's uploaded CSV
    try:
        new_df = pd.read_csv(file.file)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV file: {e}")
        
    # Validate headers
    missing = [col for col in original_features if col not in new_df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Missing required columns in CSV: {', '.join(missing)}")
        
    df_features = new_df[original_features].copy()
    
    # Run predictions
    try:
        X_trans = preprocessor.transform(df_features)
        preds = model.predict(X_trans)
        
        decoded_preds = preds.tolist()
        if problem_type in ["classification", "binary_classification"] and target_encoder is not None:
            try:
                decoded_preds = target_encoder.inverse_transform(preds).tolist()
            except Exception:
                pass
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Prediction inference error: {e}")
        
    # Write predictions column and save predictions file
    output_df = new_df.copy()
    output_df["predicx_prediction"] = decoded_preds
    
    predictions_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "predictions"
    predictions_dir.mkdir(parents=True, exist_ok=True)
    pred_filename = f"predictions_{uuid.uuid4().hex[:10]}.csv"
    pred_path = predictions_dir / pred_filename
    output_df.to_csv(pred_path, index=False)
    
    # Compute distribution-based data drift
    # Load original training dataset as baseline
    dataset_db = db.query(Dataset).filter(Dataset.id == exp.dataset_id).first()
    if not dataset_db or not Path(dataset_db.file_path).exists():
        raise HTTPException(status_code=400, detail="Original baseline dataset not found in storage")
        
    try:
        baseline_df = pd.read_csv(Path(dataset_db.file_path))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read baseline dataset: {e}")
        
    feature_drift_reports = {}
    drifted_count = 0
    
    for col in original_features:
        base_vals = baseline_df[col].dropna()
        target_vals = new_df[col].dropna()
        
        if len(base_vals) == 0 or len(target_vals) == 0:
            feature_drift_reports[col] = {
                "drift_detected": False,
                "drift_score": 0.0,
                "p_value": 1.0,
                "stat_metric": "None",
                "distribution": []
            }
            continue
            
        if pd.api.types.is_numeric_dtype(base_vals):
            # Numeric drift KS + PSI
            report = analyze_numeric_drift(base_vals, target_vals)
        else:
            # Categorical drift Chi2 + PSI
            report = analyze_categorical_drift(base_vals, target_vals)
            
        feature_drift_reports[col] = report
        if report["drift_detected"]:
            drifted_count += 1
            
    # Calculate overall status
    drift_ratio = drifted_count / len(original_features) if len(original_features) > 0 else 0.0
    if drift_ratio >= 0.5:
        overall_status = "critical"
    elif drift_ratio >= 0.2:
        overall_status = "warning"
    else:
        overall_status = "no_drift"
        
    # First 100 rows preview list of dicts
    preview_rows = output_df.head(100).to_dict(orient="records")
    # Convert any nan or inf values to None to prevent json errors
    cleaned_preview_rows = []
    for r in preview_rows:
        cleaned_row = {}
        for k, v in r.items():
            if isinstance(v, float) and (np.isnan(v) or np.isinf(v)):
                cleaned_row[k] = None
            else:
                cleaned_row[k] = v
        cleaned_preview_rows.append(cleaned_row)
        
    return {
        "predictions_filename": pred_filename,
        "preview": cleaned_preview_rows,
        "total_records": len(new_df),
        "drift_report": {
            "overall_status": overall_status,
            "drift_percentage": float(drift_ratio * 100),
            "drifted_features_count": drifted_count,
            "total_features_count": len(original_features),
            "features": feature_drift_reports
        }
    }


@router.get("/download/{filename}")
def download_predictions_file(
    filename: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    predictions_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "predictions"
    file_path = predictions_dir / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Predictions file not found")
        
    return FileResponse(
        path=str(file_path),
        filename=filename,
        media_type="text/csv"
    )
