from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ProblemTypeRequest(BaseModel):
    csv_path: str = Field(..., min_length=1)
    target_column: str = Field(..., min_length=1)


class TrainRequest(BaseModel):
    csv_path: str = Field(..., min_length=1)
    target_column: str = Field(..., min_length=1)
    problem_type: Literal["regression", "classification", "binary_classification"] | None = None


class PredictRequest(BaseModel):
    input_data: dict[str, Any]
