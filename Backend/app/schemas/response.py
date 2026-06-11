from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict


class UploadResponse(BaseModel):
    file_id: str
    csv_path: str
    columns: list[str]
    preview: list[dict[str, Any]]
    numeric_columns: list[str]
    categorical_columns: list[str]
    rows: int


class TrainResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_id: str
    best_model: str
    problem_type: str
    target_column: str
    feature_columns: list[str]
    metrics: list[dict[str, Any]]
    visualizations: dict[str, Any]
    preprocessing: dict[str, Any]
    saved_path: str


class PredictResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_id: str
    prediction: Any
    model_name: str | None = None
    problem_type: str | None = None
