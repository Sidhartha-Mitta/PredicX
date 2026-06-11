import uuid
import os
from pathlib import Path
import pandas as pd
import numpy as np
import joblib
import mlflow
import mlflow.tracking
import matplotlib
matplotlib.use('Agg') # Non-interactive backend to avoid GUI issues
import matplotlib.pyplot as plt
import seaborn as sns

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional, Union
from datetime import datetime

from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    mean_squared_error,
    mean_absolute_error,
    r2_score,
    confusion_matrix,
    roc_curve,
    auc
)

# Models
from sklearn.linear_model import LogisticRegression, LinearRegression
from sklearn.ensemble import (
    RandomForestClassifier, RandomForestRegressor,
    GradientBoostingClassifier, GradientBoostingRegressor
)
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from sklearn.svm import SVC, SVR
from xgboost import XGBClassifier, XGBRegressor

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import User, Dataset, Experiment, Run, Model
from app.services.preprocessing import _dataset_operations, _normalize_target_series
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder

router = APIRouter(tags=["train"])

BASE_DIR = Path(__file__).resolve().parents[2]
mlflow.set_tracking_uri(os.getenv("MLFLOW_TRACKING_URI", "sqlite:///mlflow.db"))

class TrainRequestSchema(BaseModel):
    dataset_id: Union[str, uuid.UUID]
    pipeline_id: str
    experiment_name: str
    target_column: str
    problem_type: str
    models_to_train: List[str]

class RetrainRequestSchema(BaseModel):
    new_dataset_id: Optional[Union[str, uuid.UUID]] = None
    updated_params: Dict[str, Any] = Field(default_factory=dict)

# Response Schemas
class RunListItemSchema(BaseModel):
    id: int
    mlflow_run_id: str
    model_name: str
    metrics: Any
    params: Any
    status: str
    created_at: datetime

    class Config:
        from_attributes = True

class ExperimentListItemSchema(BaseModel):
    id: int
    dataset_id: Union[str, uuid.UUID]
    name: str
    problem_type: str
    target_column: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True

@router.post("/train")
def train_automl(
    payload: TrainRequestSchema,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 1. Fetch Dataset & Pipeline metadata
    dataset = db.query(Dataset).filter(Dataset.id == payload.dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")

    pipeline_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "pipelines"
    pipeline_path = pipeline_dir / f"{payload.pipeline_id}.joblib"
    if not pipeline_path.exists():
        raise HTTPException(status_code=404, detail="Preprocessing pipeline file not found")

    # Load preprocessor bundle
    try:
        pipeline_bundle = joblib.load(pipeline_path)
        preprocessor = pipeline_bundle["preprocessor"]
        original_features = pipeline_bundle["original_features"]
        target_encoder = pipeline_bundle["target_encoder"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load preprocessor bundle: {e}")

    # Load dataset CSV
    csv_path = Path(dataset.file_path)
    if not csv_path.exists():
        raise HTTPException(status_code=404, detail="Dataset CSV storage file missing")

    try:
        df = pd.read_csv(csv_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error reading CSV file: {e}")

    # 2. Re-apply pipeline split & transform
    cleaned_df, _ = _dataset_operations(df)
    
    if payload.target_column not in cleaned_df.columns:
        raise HTTPException(status_code=400, detail=f"Target column '{payload.target_column}' missing")

    X = cleaned_df[original_features]
    y = cleaned_df[payload.target_column]

    problem_type = payload.problem_type
    if problem_type == "regression":
        y = pd.to_numeric(y, errors="coerce")
    else:
        y = _normalize_target_series(y)

    valid_mask = y.notna()
    X = X.loc[valid_mask].copy()
    y = y.loc[valid_mask].copy()

    # Encode target if classification
    y_encoded = y
    if problem_type in ["classification", "binary_classification"] and target_encoder is not None:
        y_encoded = target_encoder.transform(y)

    # Split
    X_train, X_test, y_train, y_test = train_test_split(X, y_encoded, test_size=0.2, random_state=42)
    
    # Transform features
    X_train_trans = preprocessor.transform(X_train)
    X_test_trans = preprocessor.transform(X_test)
    feature_names = pipeline_bundle["feature_names_out"]

    # 3. Create or Get SQLite-backed MLflow experiment
    experiment_name = f"{current_user.id}_{payload.experiment_name}"
    try:
        exp = mlflow.get_experiment_by_name(experiment_name)
        if exp is None:
            exp_id = mlflow.create_experiment(experiment_name)
        else:
            exp_id = exp.experiment_id
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"MLflow experiment setup error: {e}")

    # Create Experiment DB Record
    db_exp = db.query(Experiment).filter(Experiment.name == payload.experiment_name, Experiment.user_id == current_user.id).first()
    if not db_exp:
        db_exp = Experiment(
            user_id=current_user.id,
            dataset_id=payload.dataset_id,
            name=payload.experiment_name,
            problem_type=problem_type,
            target_column=payload.target_column,
            status="running"
        )
        db.add(db_exp)
        db.commit()
        db.refresh(db_exp)

    # 4. Train each model candidate
    runs_results = []
    temp_dir = BASE_DIR / "storage" / "temp_plots"
    temp_dir.mkdir(parents=True, exist_ok=True)

    for model_name in payload.models_to_train:
        # Instantiate model
        if problem_type in ["classification", "binary_classification"]:
            if model_name == "LogisticRegression":
                model = LogisticRegression(max_iter=1000, random_state=42)
                params = {"max_iter": 1000}
            elif model_name == "RandomForest":
                model = RandomForestClassifier(n_estimators=100, random_state=42)
                params = {"n_estimators": 100}
            elif model_name == "XGBoost":
                model = XGBClassifier(use_label_encoder=False, eval_metric="logloss", random_state=42)
                params = {"eval_metric": "logloss", "n_estimators": 100}
            elif model_name == "DecisionTree":
                model = DecisionTreeClassifier(max_depth=5, random_state=42)
                params = {"max_depth": 5}
            elif model_name == "GradientBoosting":
                model = GradientBoostingClassifier(n_estimators=100, random_state=42)
                params = {"n_estimators": 100}
            elif model_name == "SVM":
                model = SVC(probability=True, random_state=42)
                params = {"probability": True}
            else:
                continue
        else:
            if model_name == "LinearRegression":
                model = LinearRegression()
                params = {}
            elif model_name == "RandomForest":
                model = RandomForestRegressor(n_estimators=100, random_state=42)
                params = {"n_estimators": 100}
            elif model_name == "XGBoost":
                model = XGBRegressor(random_state=42)
                params = {"n_estimators": 100}
            elif model_name == "DecisionTree":
                model = DecisionTreeRegressor(max_depth=5, random_state=42)
                params = {"max_depth": 5}
            elif model_name == "GradientBoosting":
                model = GradientBoostingRegressor(n_estimators=100, random_state=42)
                params = {"n_estimators": 100}
            elif model_name == "SVM":
                model = SVR()
                params = {}
            else:
                continue

        run_status = "success"
        try:
            with mlflow.start_run(experiment_id=exp_id, run_name=model_name) as run:
                mlflow_run_id = run.info.run_id
                
                # Tags
                mlflow.set_tags({
                    "user_id": str(current_user.id),
                    "dataset_id": str(payload.dataset_id),
                    "pipeline_id": str(payload.pipeline_id),
                    "model_name": model_name,
                    "problem_type": problem_type
                })
                
                # Log model parameters
                for k, v in params.items():
                    mlflow.log_param(k, v)
                
                # Fit
                model.fit(X_train_trans, y_train)
                
                # Evaluate
                y_pred = model.predict(X_test_trans)
                
                metrics = {}
                if problem_type in ["classification", "binary_classification"]:
                    metrics["accuracy"] = float(accuracy_score(y_test, y_pred))
                    metrics["f1_weighted"] = float(f1_score(y_test, y_pred, average="weighted"))
                    metrics["precision"] = float(precision_score(y_test, y_pred, average="weighted", zero_division=0))
                    metrics["recall"] = float(recall_score(y_test, y_pred, average="weighted", zero_division=0))
                    
                    if len(np.unique(y_test)) == 2:
                        try:
                            if hasattr(model, "predict_proba"):
                                y_probs = model.predict_proba(X_test_trans)[:, 1]
                                metrics["roc_auc"] = float(roc_auc_score(y_test, y_probs))
                        except Exception:
                            pass
                else:
                    metrics["rmse"] = float(np.sqrt(mean_squared_error(y_test, y_pred)))
                    metrics["mae"] = float(mean_absolute_error(y_test, y_pred))
                    metrics["r2"] = float(r2_score(y_test, y_pred))

                # Log metrics
                for k, v in metrics.items():
                    mlflow.log_metric(k, v)

                # Save plots as artifacts
                # A. Confusion Matrix (Classification only)
                if problem_type in ["classification", "binary_classification"]:
                    cm = confusion_matrix(y_test, y_pred)
                    plt.figure(figsize=(6, 5))
                    sns.heatmap(cm, annot=True, fmt='d', cmap='Blues')
                    plt.title(f'Confusion Matrix - {model_name}')
                    plt.ylabel('True Label')
                    plt.xlabel('Predicted Label')
                    cm_path = temp_dir / f"cm_{uuid.uuid4()}.png"
                    plt.savefig(str(cm_path))
                    plt.close()
                    mlflow.log_artifact(str(cm_path), "plots")
                    cm_path.unlink(missing_ok=True)

                    # ROC Curve (Binary classification only)
                    if len(np.unique(y_test)) == 2 and hasattr(model, "predict_proba"):
                        y_probs = model.predict_proba(X_test_trans)[:, 1]
                        fpr, tpr, _ = roc_curve(y_test, y_probs)
                        roc_auc = auc(fpr, tpr)
                        plt.figure(figsize=(6, 5))
                        plt.plot(fpr, tpr, color='darkorange', lw=2, label=f'ROC curve (area = {roc_auc:.2f})')
                        plt.plot([0, 1], [0, 1], color='navy', lw=2, linestyle='--')
                        plt.xlim([0.0, 1.0])
                        plt.ylim([0.0, 1.05])
                        plt.xlabel('False Positive Rate')
                        plt.ylabel('True Positive Rate')
                        plt.title(f'ROC Curve - {model_name}')
                        plt.legend(loc="lower right")
                        roc_path = temp_dir / f"roc_{uuid.uuid4()}.png"
                        plt.savefig(str(roc_path))
                        plt.close()
                        mlflow.log_artifact(str(roc_path), "plots")
                        roc_path.unlink(missing_ok=True)

                # B. Feature Importance Plot
                importances = None
                if hasattr(model, "feature_importances_"):
                    importances = model.feature_importances_
                elif hasattr(model, "coef_"):
                    importances = np.abs(model.coef_[0]) if len(model.coef_.shape) > 1 else np.abs(model.coef_)
                
                if importances is not None and len(importances) == len(feature_names):
                    plt.figure(figsize=(8, 6))
                    feat_importances = pd.Series(importances, index=feature_names)
                    feat_importances.nlargest(15).plot(kind='barh')
                    plt.title(f'Feature Importance - {model_name}')
                    plt.tight_layout()
                    fi_path = temp_dir / f"fi_{uuid.uuid4()}.png"
                    plt.savefig(str(fi_path))
                    plt.close()
                    mlflow.log_artifact(str(fi_path), "plots")
                    fi_path.unlink(missing_ok=True)

                # C. Save Model Bundle locally & Log as artifact
                model_uuid = str(uuid.uuid4())
                model_save_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "models"
                model_save_dir.mkdir(parents=True, exist_ok=True)
                model_path = model_save_dir / f"{model_uuid}.joblib"
                
                model_bundle = {
                    "model_id": model_uuid,
                    "model": model,
                    "preprocessor": preprocessor,
                    "feature_names": feature_names,
                    "problem_type": problem_type,
                    "target_column": payload.target_column,
                    "target_encoder": target_encoder,
                    "model_name": model_name
                }
                joblib.dump(model_bundle, model_path)
                mlflow.log_artifact(str(model_path), "model_bundle")

        except Exception as e:
            run_status = "failed"
            print(f"Model training error for {model_name}: {e}")
            metrics = {}
            params = {}
            mlflow_run_id = f"failed_{uuid.uuid4()}"
            model_path = ""

        # Write run record to local database
        db_run = Run(
            experiment_id=db_exp.id,
            user_id=current_user.id,
            mlflow_run_id=mlflow_run_id,
            model_name=model_name,
            metrics_json=metrics,
            params_json={
                "pipeline_id": payload.pipeline_id,
                "hyperparameters": params,
                "model_path": str(model_path) if run_status == "success" else ""
            },
            status=run_status
        )
        db.add(db_run)
        db.commit()
        db.refresh(db_run)

        if run_status == "success":
            runs_results.append({
                "run_id": db_run.id,
                "mlflow_run_id": mlflow_run_id,
                "model_name": model_name,
                "metrics": metrics,
                "params": params,
                "status": run_status,
                "model_path": str(model_path)
            })

    # Update Experiment DB Status
    db_exp.status = "complete" if len(runs_results) > 0 else "failed"
    db.commit()

    if len(runs_results) == 0:
        raise HTTPException(status_code=500, detail="AutoML failed. All training candidates failed.")

    # 5. Determine the best model and register it
    # Classification primary: accuracy, Regression primary: r2
    primary_metric = "accuracy" if problem_type in ["classification", "binary_classification"] else "r2"
    
    if problem_type in ["classification", "binary_classification"]:
        best_run = max(runs_results, key=lambda x: x["metrics"].get(primary_metric, 0.0))
    else:
        best_run = max(runs_results, key=lambda x: x["metrics"].get(primary_metric, -999.0))

    best_run_db = db.query(Run).filter(Run.id == best_run["run_id"]).first()

    # Save best model to models table
    db_model = Model(
        run_id=best_run_db.id,
        user_id=current_user.id,
        model_name=best_run["model_name"],
        model_path=best_run["model_path"],
        is_best=True,
        promoted_to_production=False
    )
    db.add(db_model)
    db.commit()

    # Register in MLflow Model Registry
    try:
        model_name_reg = f"{current_user.id}_{payload.experiment_name}_best"
        mlflow.register_model(
            model_uri=f"runs/{best_run['mlflow_run_id']}/model_bundle",
            name=model_name_reg
        )
        
        # Promote registry stage to Staging
        client = mlflow.tracking.MlflowClient()
        latest_versions = client.get_latest_versions(model_name_reg)
        if latest_versions:
            client.transition_model_version_stage(
                name=model_name_reg,
                version=latest_versions[0].version,
                stage="Staging"
            )
    except Exception as reg_err:
        print(f"Warning: MLflow registry failed: {reg_err}")

    return {
        "experiment_id": db_exp.id,
        "best_model_id": db_model.id,
        "best_model_name": db_model.model_name,
        "results": runs_results
    }


@router.get("/experiments", response_model=List[ExperimentListItemSchema])
def list_experiments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    exps = db.query(Experiment).filter(Experiment.user_id == current_user.id).order_by(Experiment.created_at.desc()).all()
    return exps


@router.get("/experiments/{experiment_id}/runs", response_model=List[RunListItemSchema])
def list_runs(
    experiment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Verify experiment ownership
    exp = db.query(Experiment).filter(Experiment.id == experiment_id, Experiment.user_id == current_user.id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    runs = db.query(Run).filter(Run.experiment_id == experiment_id, Run.user_id == current_user.id).order_by(Run.created_at.desc()).all()
    return runs


@router.post("/experiments/{run_id}/retrain")
def retrain_model(
    run_id: int,
    payload: RetrainRequestSchema,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Load original run
    orig_run = db.query(Run).filter(Run.id == run_id, Run.user_id == current_user.id).first()
    if not orig_run:
        raise HTTPException(status_code=404, detail="Run not found")

    orig_exp = db.query(Experiment).filter(Experiment.id == orig_run.experiment_id).first()
    
    # Get parameters
    params_data = orig_run.params_json
    pipeline_id = params_data.get("pipeline_id")
    orig_hyperparams = params_data.get("hyperparameters", {})
    
    # Target dataset
    dataset_id = payload.new_dataset_id or orig_exp.dataset_id
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Ingested dataset not found")

    pipeline_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "pipelines"
    pipeline_path = pipeline_dir / f"{pipeline_id}.joblib"
    if not pipeline_path.exists():
        raise HTTPException(status_code=404, detail="Original pipeline bundle missing")

    # Load preprocessor
    try:
        pipeline_bundle = joblib.load(pipeline_path)
        preprocessor = pipeline_bundle["preprocessor"]
        original_features = pipeline_bundle["original_features"]
        target_encoder = pipeline_bundle["target_encoder"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load pipeline bundle: {e}")

    # Load dataset
    try:
        df = pd.read_csv(Path(dataset.file_path))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read CSV: {e}")

    # Process dataset split
    cleaned_df, _ = _dataset_operations(df)
    
    if orig_exp.target_column not in cleaned_df.columns:
        raise HTTPException(status_code=400, detail=f"Target column '{orig_exp.target_column}' missing in dataset")

    X = cleaned_df[original_features]
    y = cleaned_df[orig_exp.target_column]

    problem_type = orig_exp.problem_type
    if problem_type == "regression":
        y = pd.to_numeric(y, errors="coerce")
    else:
        y = _normalize_target_series(y)

    valid_mask = y.notna()
    X = X.loc[valid_mask].copy()
    y = y.loc[valid_mask].copy()

    y_encoded = y
    if problem_type in ["classification", "binary_classification"] and target_encoder is not None:
        y_encoded = target_encoder.transform(y)

    X_train, X_test, y_train, y_test = train_test_split(X, y_encoded, test_size=0.2, random_state=42)
    
    X_train_trans = preprocessor.transform(X_train)
    X_test_trans = preprocessor.transform(X_test)
    feature_names = pipeline_bundle["feature_names_out"]

    # Retrieve experiment ID in MLflow
    experiment_name = f"{current_user.id}_{orig_exp.name}"
    exp_mlflow = mlflow.get_experiment_by_name(experiment_name)
    exp_id = exp_mlflow.experiment_id

    # Build model params (merge original and user's retrain inputs)
    merged_params = {**orig_hyperparams, **payload.updated_params}
    model_name = orig_run.model_name

    # Instantiate
    if problem_type in ["classification", "binary_classification"]:
        if model_name == "LogisticRegression":
            model = LogisticRegression(max_iter=merged_params.get("max_iter", 1000), random_state=42)
        elif model_name == "RandomForest":
            n_est = int(merged_params.get("n_estimators", 100))
            max_depth = merged_params.get("max_depth", None)
            if max_depth is not None:
                max_depth = int(max_depth)
            model = RandomForestClassifier(n_estimators=n_est, max_depth=max_depth, random_state=42)
        elif model_name == "XGBoost":
            n_est = int(merged_params.get("n_estimators", 100))
            max_depth = merged_params.get("max_depth", 6)
            if max_depth is not None:
                max_depth = int(max_depth)
            lr = float(merged_params.get("learning_rate", 0.3))
            model = XGBClassifier(n_estimators=n_est, max_depth=max_depth, learning_rate=lr, use_label_encoder=False, eval_metric="logloss", random_state=42)
        elif model_name == "DecisionTree":
            max_depth = merged_params.get("max_depth", None)
            if max_depth is not None:
                max_depth = int(max_depth)
            model = DecisionTreeClassifier(max_depth=max_depth, random_state=42)
        elif model_name == "GradientBoosting":
            n_est = int(merged_params.get("n_estimators", 100))
            max_depth = merged_params.get("max_depth", 3)
            if max_depth is not None:
                max_depth = int(max_depth)
            lr = float(merged_params.get("learning_rate", 0.1))
            model = GradientBoostingClassifier(n_estimators=n_est, max_depth=max_depth, learning_rate=lr, random_state=42)
        elif model_name == "SVM":
            model = SVC(probability=True, random_state=42)
        else:
            raise HTTPException(status_code=400, detail="Unsupported model type")
    else:
        if model_name == "LinearRegression":
            model = LinearRegression()
        elif model_name == "RandomForest":
            n_est = int(merged_params.get("n_estimators", 100))
            max_depth = merged_params.get("max_depth", None)
            if max_depth is not None:
                max_depth = int(max_depth)
            model = RandomForestRegressor(n_estimators=n_est, max_depth=max_depth, random_state=42)
        elif model_name == "XGBoost":
            n_est = int(merged_params.get("n_estimators", 100))
            max_depth = merged_params.get("max_depth", 6)
            if max_depth is not None:
                max_depth = int(max_depth)
            lr = float(merged_params.get("learning_rate", 0.3))
            model = XGBRegressor(n_estimators=n_est, max_depth=max_depth, learning_rate=lr, random_state=42)
        elif model_name == "DecisionTree":
            max_depth = merged_params.get("max_depth", None)
            if max_depth is not None:
                max_depth = int(max_depth)
            model = DecisionTreeRegressor(max_depth=max_depth, random_state=42)
        elif model_name == "GradientBoosting":
            n_est = int(merged_params.get("n_estimators", 100))
            max_depth = merged_params.get("max_depth", 3)
            if max_depth is not None:
                max_depth = int(max_depth)
            lr = float(merged_params.get("learning_rate", 0.1))
            model = GradientBoostingRegressor(n_estimators=n_est, max_depth=max_depth, learning_rate=lr, random_state=42)
        elif model_name == "SVM":
            model = SVR()
        else:
            raise HTTPException(status_code=400, detail="Unsupported model type")

    # Fit and log new run
    temp_dir = BASE_DIR / "storage" / "temp_plots"
    temp_dir.mkdir(parents=True, exist_ok=True)
    
    try:
        with mlflow.start_run(experiment_id=exp_id, run_name=f"{model_name}_retrain") as run:
            new_run_id = run.info.run_id
            
            mlflow.set_tags({
                "user_id": str(current_user.id),
                "dataset_id": str(dataset_id),
                "pipeline_id": str(pipeline_id),
                "model_name": model_name,
                "problem_type": problem_type,
                "retrained_from": orig_run.mlflow_run_id
            })
            
            for k, v in merged_params.items():
                mlflow.log_param(k, v)
                
            model.fit(X_train_trans, y_train)
            y_pred = model.predict(X_test_trans)
            
            metrics = {}
            if problem_type in ["classification", "binary_classification"]:
                metrics["accuracy"] = float(accuracy_score(y_test, y_pred))
                metrics["f1_weighted"] = float(f1_score(y_test, y_pred, average="weighted"))
                metrics["precision"] = float(precision_score(y_test, y_pred, average="weighted", zero_division=0))
                metrics["recall"] = float(recall_score(y_test, y_pred, average="weighted", zero_division=0))
                
                if len(np.unique(y_test)) == 2 and hasattr(model, "predict_proba"):
                    y_probs = model.predict_proba(X_test_trans)[:, 1]
                    metrics["roc_auc"] = float(roc_auc_score(y_test, y_probs))
            else:
                metrics["rmse"] = float(np.sqrt(mean_squared_error(y_test, y_pred)))
                metrics["mae"] = float(mean_absolute_error(y_test, y_pred))
                metrics["r2"] = float(r2_score(y_test, y_pred))
                
            for k, v in metrics.items():
                mlflow.log_metric(k, v)
                
            # Artifact confusion matrix
            if problem_type in ["classification", "binary_classification"]:
                cm = confusion_matrix(y_test, y_pred)
                plt.figure(figsize=(6, 5))
                sns.heatmap(cm, annot=True, fmt='d', cmap='Blues')
                plt.title(f'Confusion Matrix - {model_name} Retrained')
                cm_path = temp_dir / f"cm_{uuid.uuid4()}.png"
                plt.savefig(str(cm_path))
                plt.close()
                mlflow.log_artifact(str(cm_path), "plots")
                cm_path.unlink(missing_ok=True)
                
            # Save new model bundle
            model_uuid = str(uuid.uuid4())
            model_save_dir = BASE_DIR / "storage" / "users" / str(current_user.id) / "models"
            model_save_dir.mkdir(parents=True, exist_ok=True)
            model_path = model_save_dir / f"{model_uuid}.joblib"
            
            model_bundle = {
                "model_id": model_uuid,
                "model": model,
                "preprocessor": preprocessor,
                "feature_names": feature_names,
                "problem_type": problem_type,
                "target_column": orig_exp.target_column,
                "target_encoder": target_encoder,
                "model_name": model_name
            }
            joblib.dump(model_bundle, model_path)
            mlflow.log_artifact(str(model_path), "model_bundle")
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Retraining execution error: {e}")

    # Commit run
    db_run = Run(
        experiment_id=orig_exp.id,
        user_id=current_user.id,
        mlflow_run_id=new_run_id,
        model_name=model_name,
        metrics_json=metrics,
        params_json={
            "pipeline_id": pipeline_id,
            "hyperparameters": merged_params,
            "model_path": str(model_path)
        },
        status="success"
    )
    db.add(db_run)
    db.commit()
    db.refresh(db_run)

    # Compare with current best model in DB for this user & experiment
    current_best_model_db = (
        db.query(Model)
        .join(Run)
        .filter(Run.experiment_id == orig_exp.id, Model.user_id == current_user.id, Model.is_best == True)
        .first()
    )

    is_better = False
    primary_metric = "accuracy" if problem_type in ["classification", "binary_classification"] else "r2"
    
    if current_best_model_db:
        # Load best model's run metrics
        best_run_db = db.query(Run).filter(Run.id == current_best_model_db.run_id).first()
        best_metric_val = best_run_db.metrics_json.get(primary_metric, -999.0)
        new_metric_val = metrics.get(primary_metric, -999.0)
        
        if problem_type in ["classification", "binary_classification"]:
            if new_metric_val > best_metric_val:
                is_better = True
        else:
            if new_metric_val > best_metric_val:
                is_better = True
                
        if is_better:
            # Demote old best
            current_best_model_db.is_best = False
            
            # Create new best
            new_best_model = Model(
                run_id=db_run.id,
                user_id=current_user.id,
                model_name=model_name,
                model_path=str(model_path),
                is_best=True,
                promoted_to_production=False
            )
            db.add(new_best_model)
            db.commit()
            
            # Register in registry
            try:
                model_name_reg = f"{current_user.id}_{orig_exp.name}_best"
                mlflow.register_model(
                    model_uri=f"runs/{new_run_id}/model_bundle",
                    name=model_name_reg
                )
            except Exception as r_err:
                print(f"Warning: model registration update failed: {r_err}")
    else:
        # No best model was saved (fallback), promote this one
        new_best_model = Model(
            run_id=db_run.id,
            user_id=current_user.id,
            model_name=model_name,
            model_path=str(model_path),
            is_best=True,
            promoted_to_production=False
        )
        db.add(new_best_model)
        db.commit()
        is_better = True

    return {
        "success": True,
        "run_id": db_run.id,
        "mlflow_run_id": new_run_id,
        "metrics": metrics,
        "is_promoted_to_best": is_better
    }
