from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import User, Dataset, Experiment, Run, Model
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from datetime import datetime

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

class RunSchema(BaseModel):
    id: int
    experiment_id: int
    mlflow_run_id: str
    model_name: str
    metrics: Any
    params: Any
    status: str
    created_at: datetime

    class Config:
        from_attributes = True

class BestModelSchema(BaseModel):
    id: int
    model_name: str
    model_path: str
    is_best: bool
    promoted_to_production: bool
    created_at: datetime
    metrics: Optional[Any] = None

    class Config:
        from_attributes = True

class DashboardResponse(BaseModel):
    total_datasets: int
    total_experiments: int
    total_models: int
    recent_runs: List[RunSchema]
    best_model: Optional[BestModelSchema] = None

@router.get("", response_model=DashboardResponse)
def get_dashboard_stats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Total counts scoped to current user
    total_datasets = db.query(Dataset).filter(Dataset.user_id == current_user.id).count()
    total_experiments = db.query(Experiment).filter(Experiment.user_id == current_user.id).count()
    total_models = db.query(Model).filter(Model.user_id == current_user.id).count()

    # Recent 5 runs
    db_runs = (
        db.query(Run)
        .filter(Run.user_id == current_user.id)
        .order_by(Run.created_at.desc())
        .limit(5)
        .all()
    )

    # Format runs
    recent_runs = []
    for run in db_runs:
        recent_runs.append(
            RunSchema(
                id=run.id,
                experiment_id=run.experiment_id,
                mlflow_run_id=run.mlflow_run_id,
                model_name=run.model_name,
                metrics=run.metrics_json,
                params=run.params_json,
                status=run.status,
                created_at=run.created_at,
            )
        )

    # Best performing model across all experiments (is_best = True)
    # We can fetch the most recently created best model
    best_model_db = (
        db.query(Model)
        .filter(Model.user_id == current_user.id, Model.is_best == True)
        .order_by(Model.created_at.desc())
        .first()
    )

    best_model = None
    if best_model_db:
        # Load metrics from the run
        run_db = db.query(Run).filter(Run.id == best_model_db.run_id).first()
        metrics = run_db.metrics_json if run_db else None
        
        best_model = BestModelSchema(
            id=best_model_db.id,
            model_name=best_model_db.model_name,
            model_path=best_model_db.model_path,
            is_best=best_model_db.is_best,
            promoted_to_production=best_model_db.promoted_to_production,
            created_at=best_model_db.created_at,
            metrics=metrics
        )

    return DashboardResponse(
        total_datasets=total_datasets,
        total_experiments=total_experiments,
        total_models=total_models,
        recent_runs=recent_runs,
        best_model=best_model,
    )
