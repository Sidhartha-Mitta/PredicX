from __future__ import annotations

import math
import uuid
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import joblib
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import (
    OneHotEncoder, 
    StandardScaler, 
    MinMaxScaler, 
    RobustScaler, 
    OrdinalEncoder, 
    LabelEncoder
)
from sklearn.feature_extraction.text import TfidfVectorizer, CountVectorizer
from sklearn.base import BaseEstimator, TransformerMixin

BASE_DIR = Path(__file__).resolve().parents[2]

@dataclass
class PreparedData:
    X_train: pd.DataFrame
    X_test: pd.DataFrame
    y_train: pd.Series
    y_test: pd.Series
    preprocessor: ColumnTransformer
    feature_columns: list[str]
    report: dict


# --- Custom Transformers ---

class TextSqueezer(BaseEstimator, TransformerMixin):
    def fit(self, X, y=None):
        self.fitted_ = True
        return self
    def transform(self, X):
        if isinstance(X, pd.DataFrame):
            return X.iloc[:, 0].fillna("").astype(str).tolist()
        arr = np.asarray(X)
        if len(arr.shape) > 1 and arr.shape[1] == 1:
            arr = np.squeeze(arr, axis=1)
        elif len(arr.shape) > 1:
            arr = arr[:, 0]
        return arr.astype(str).tolist()


class DateTimeExtractor(BaseEstimator, TransformerMixin):
    def __init__(self, cols=None):
        self.cols = cols
        
    def fit(self, X, y=None):
        self.fitted_ = True
        return self
        
    def transform(self, X):
        X_out = pd.DataFrame(index=X.index)
        columns_to_process = self.cols if self.cols is not None else (X.columns if isinstance(X, pd.DataFrame) else range(X.shape[1]))
        
        for i, col in enumerate(columns_to_process):
            col_name = col if isinstance(X, pd.DataFrame) else f"date_{i}"
            col_data = X[col] if isinstance(X, pd.DataFrame) else X[:, i]
            series = pd.to_datetime(col_data, errors='coerce')
            
            X_out[f"{col_name}_year"] = series.dt.year.fillna(0).astype(int)
            X_out[f"{col_name}_month"] = series.dt.month.fillna(0).astype(int)
            X_out[f"{col_name}_day"] = series.dt.day.fillna(0).astype(int)
            X_out[f"{col_name}_dayofweek"] = series.dt.dayofweek.fillna(-1).astype(int)
            X_out[f"{col_name}_is_weekend"] = series.dt.dayofweek.isin([5, 6]).astype(int)
            
        return X_out


class BooleanMapper(BaseEstimator, TransformerMixin):
    def fit(self, X, y=None):
        self.fitted_ = True
        return self
    def transform(self, X):
        if isinstance(X, pd.DataFrame):
            X_mapped = X.copy()
            for col in X_mapped.columns:
                X_mapped[col] = X_mapped[col].map(lambda v: 1 if str(v).lower() in ['true', 'yes', '1', '1.0'] else 0)
            return X_mapped
        
        arr = np.asarray(X)
        mapped = np.vectorize(lambda v: 1 if str(v).lower() in ['true', 'yes', '1', '1.0'] else 0)(arr)
        return mapped


# --- Existing Pipeline Helpers ---

def _normalize_target_series(target_series: pd.Series) -> pd.Series:
    cleaned = target_series.dropna()
    if cleaned.empty:
        return cleaned

    if pd.api.types.is_numeric_dtype(cleaned):
        return cleaned

    if pd.api.types.is_object_dtype(cleaned) or pd.api.types.is_string_dtype(cleaned):
        stripped = cleaned.map(lambda v: v.strip() if isinstance(v, str) else v)
        numeric = pd.to_numeric(stripped, errors="coerce")
        non_null_count = int(stripped.notna().sum())
        if non_null_count > 0 and (int(numeric.notna().sum()) / non_null_count) >= 0.9:
            return numeric
        return stripped

    return cleaned


def detect_problem_type(target_series: pd.Series) -> str:
    non_null = _normalize_target_series(target_series)
    if non_null.empty:
        raise ValueError("Target column has only missing values")

    unique_count = int(non_null.nunique())
    unique_ratio = unique_count / max(int(len(non_null)), 1)
    is_numeric = pd.api.types.is_numeric_dtype(non_null)

    if unique_count == 2:
        return "binary_classification"

    if is_numeric:
        is_integer_like = np.allclose(non_null.to_numpy(dtype=float), np.round(non_null.to_numpy(dtype=float)))
        if unique_count <= 20 and is_integer_like and unique_ratio <= 0.15:
            return "classification"
        return "regression"

    return "classification"


def build_preprocessor(numeric_columns: list[str], categorical_columns: list[str]) -> ColumnTransformer:
    numeric_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="mean")),
            ("scaler", StandardScaler()),
        ]
    )

    categorical_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore")),
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("numeric", numeric_pipeline, numeric_columns),
            ("categorical", categorical_pipeline, categorical_columns),
        ]
    )


def _dataset_operations(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    rows_before = int(len(df))
    duplicate_rows = int(df.duplicated().sum())

    cleaned = df.drop_duplicates().copy()
    object_cols = cleaned.select_dtypes(include="object").columns
    for col in object_cols:
        cleaned[col] = cleaned[col].map(lambda v: v.strip() if isinstance(v, str) else v)

    cleaned = cleaned.replace([np.inf, -np.inf], np.nan)

    report = {
        "rows_before": rows_before,
        "rows_after": int(len(cleaned)),
        "duplicates_removed": duplicate_rows,
    }
    return cleaned, report


def prepare_training_data(df: pd.DataFrame, target_column: str, problem_type: str) -> dict:
    cleaned_df, report = _dataset_operations(df)

    X = cleaned_df.drop(columns=[target_column])
    y = cleaned_df[target_column]

    if problem_type == "regression":
        y = pd.to_numeric(y, errors="coerce")
    else:
        y = _normalize_target_series(y)

    target_rows_before = int(len(y))
    valid_target_mask = y.notna()
    X = X.loc[valid_target_mask].copy()
    y = y.loc[valid_target_mask].copy()

    report["rows_removed_missing_target"] = target_rows_before - int(len(y))

    if X.empty:
        raise ValueError("No feature rows available after preprocessing")
    if y.empty:
        raise ValueError("Target column has no valid values after preprocessing")
    if len(X) < 3:
        raise ValueError("Need at least 3 rows for train/test split")

    if problem_type == "classification" or problem_type == "binary_classification":
        class_counts = y.value_counts()
        if len(class_counts) < 2:
            raise ValueError("Classification requires at least 2 classes")
        if int(class_counts.min()) < 2:
            raise ValueError("Each class must have at least 2 samples")

    numeric_columns = X.select_dtypes(include="number").columns.tolist()
    categorical_columns = X.select_dtypes(exclude="number").columns.tolist()

    preprocessor = build_preprocessor(numeric_columns=numeric_columns, categorical_columns=categorical_columns)

    report["numeric_columns"] = numeric_columns
    report["categorical_columns"] = categorical_columns
    report["feature_count"] = int(X.shape[1])

    if problem_type in ["classification", "binary_classification"]:
        n_samples = len(X)
        n_classes = int(y.nunique())
        test_size = max(math.ceil(n_samples * 0.2), n_classes)
        if test_size >= n_samples:
            test_size = n_samples - 1

        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=test_size,
            random_state=42,
            stratify=y,
        )
    else:
        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=0.2,
            random_state=42,
        )

    return {
        "X_train": X_train,
        "X_test": X_test,
        "y_train": y_train,
        "y_test": y_test,
        "preprocessor": preprocessor,
        "feature_columns": X.columns.tolist(),
        "report": report,
    }


# --- Pipeline Recommendation & Application logic ---

def recommend_pipeline_config(df: pd.DataFrame, target_column: str) -> dict:
    if target_column not in df.columns:
        raise ValueError(f"Target column '{target_column}' not found in dataset")
        
    problem_type = detect_problem_type(df[target_column])
    
    from app.routers.datasets import analyze_dataframe
    columns_info, stats_info, row_count, column_count = analyze_dataframe(df)
    
    columns_rec = []
    for col, col_type in columns_info.items():
        if col == target_column:
            continue
            
        stat = stats_info.get(col, {})
        null_pct = stat.get("null_pct", 0.0)
        unique_count = stat.get("unique_count", 0)
        
        rec = {
            "name": col,
            "detected_type": col_type,
            "null_pct": null_pct,
            "exclude": False,
            "options": {}
        }
        
        if col_type == "numeric":
            rec.update({
                "recommended_imputer": "mean" if null_pct < 20 else "median" if null_pct > 0 else "none",
                "recommended_scaler": "standard",
                "options": {
                    "imputers": ["mean", "median", "most_frequent", "constant", "drop", "none"],
                    "scalers": ["standard", "minmax", "robust", "none"]
                }
            })
        elif col_type in ["categorical", "high_cardinality"]:
            is_high = (col_type == "high_cardinality")
            rec.update({
                "recommended_imputer": "most_frequent" if null_pct > 0 else "none",
                "recommended_encoder": "drop" if is_high else ("onehot" if unique_count <= 10 else "ordinal"),
                "options": {
                    "imputers": ["most_frequent", "constant", "drop", "none"],
                    "encoders": ["onehot", "ordinal", "drop"]
                }
            })
            if is_high:
                rec["exclude"] = True
        elif col_type == "text":
            rec.update({
                "recommended_vectorizer": "tfidf",
                "options": {
                    "vectorizers": ["tfidf", "count", "drop"]
                }
            })
        elif col_type == "datetime":
            rec.update({
                "recommended_action": "extract_features",
                "options": {
                    "actions": ["extract_features", "drop"]
                }
            })
        elif col_type == "boolean":
            rec.update({
                "recommended_action": "map_0_1",
                "options": {
                    "actions": ["map_0_1", "drop"]
                }
            })
            
        columns_rec.append(rec)
        
    target_series = df[target_column].dropna()
    target_info = {
        "unique_values": int(target_series.nunique())
    }
    
    if problem_type in ["classification", "binary_classification"]:
        counts = target_series.value_counts(normalize=True).to_dict()
        target_info["class_balance"] = {str(k): float(v) for k, v in counts.items()}
    else:
        target_info["distribution"] = {
            "mean": float(target_series.mean()) if len(target_series) > 0 else 0.0,
            "std": float(target_series.std()) if len(target_series) > 1 else 0.0,
            "min": float(target_series.min()) if len(target_series) > 0 else 0.0,
            "max": float(target_series.max()) if len(target_series) > 0 else 0.0,
        }
        
    return {
        "columns": columns_rec,
        "problem_type": problem_type,
        "target_column": target_column,
        "target_info": target_info
    }


def apply_pipeline_config(df: pd.DataFrame, target_column: str, pipeline_config: dict, user_id: int) -> dict:
    cleaned_df, report = _dataset_operations(df)
    
    if target_column not in cleaned_df.columns:
        raise ValueError(f"Target column '{target_column}' not found in dataset")
        
    X = cleaned_df.drop(columns=[target_column])
    y = cleaned_df[target_column]
    
    problem_type = pipeline_config.get("problem_type", "classification")
    if problem_type == "regression":
        y = pd.to_numeric(y, errors="coerce")
    else:
        y = _normalize_target_series(y)
        
    valid_mask = y.notna()
    X = X.loc[valid_mask].copy()
    y = y.loc[valid_mask].copy()
    
    if X.empty:
        raise ValueError("No feature rows available after dropping null targets")
        
    columns_config = pipeline_config.get("columns", [])
    
    transformers = []
    original_features_list = []
    
    for col_cfg in columns_config:
        col_name = col_cfg.get("name")
        if col_name not in X.columns:
            continue
            
        exclude = col_cfg.get("exclude", False)
        if exclude:
            continue
            
        original_features_list.append(col_name)
        col_type = col_cfg.get("detected_type", "categorical")
        
        steps = []
        
        if col_type == "numeric":
            imputer_str = col_cfg.get("imputer", col_cfg.get("recommended_imputer", "mean"))
            scaler_str = col_cfg.get("scaler", col_cfg.get("recommended_scaler", "standard"))
            
            if imputer_str != "none" and imputer_str != "drop":
                strategy = imputer_str if imputer_str in ["mean", "median", "most_frequent"] else "constant"
                fill_val = 0 if imputer_str == "constant" else None
                steps.append(("imputer", SimpleImputer(strategy=strategy, fill_value=fill_val)))
                
            if scaler_str == "standard":
                steps.append(("scaler", StandardScaler()))
            elif scaler_str == "minmax":
                steps.append(("scaler", MinMaxScaler()))
            elif scaler_str == "robust":
                steps.append(("scaler", RobustScaler()))
                
        elif col_type in ["categorical", "high_cardinality"]:
            imputer_str = col_cfg.get("imputer", col_cfg.get("recommended_imputer", "most_frequent"))
            encoder_str = col_cfg.get("encoder", col_cfg.get("recommended_encoder", "onehot"))
            
            if encoder_str == "drop":
                original_features_list.pop()
                continue
                
            if imputer_str != "none" and imputer_str != "drop":
                strategy = imputer_str if imputer_str in ["most_frequent"] else "constant"
                fill_val = "missing" if imputer_str == "constant" else None
                steps.append(("imputer", SimpleImputer(strategy=strategy, fill_value=fill_val)))
                
            if encoder_str == "onehot":
                steps.append(("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)))
            elif encoder_str == "ordinal":
                steps.append(("encoder", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)))
                
        elif col_type == "text":
            vectorizer_str = col_cfg.get("vectorizer", col_cfg.get("recommended_vectorizer", "tfidf"))
            if vectorizer_str == "drop":
                original_features_list.pop()
                continue
                
            steps.append(("squeeze", TextSqueezer()))
            if vectorizer_str == "tfidf":
                steps.append(("vectorizer", TfidfVectorizer(max_features=500)))
            elif vectorizer_str == "count":
                steps.append(("vectorizer", CountVectorizer(max_features=500)))
                
        elif col_type == "datetime":
            action_str = col_cfg.get("action", col_cfg.get("recommended_action", "extract_features"))
            if action_str == "drop":
                original_features_list.pop()
                continue
                
            steps.append(("extractor", DateTimeExtractor()))
            
        elif col_type == "boolean":
            action_str = col_cfg.get("action", col_cfg.get("recommended_action", "map_0_1"))
            if action_str == "drop":
                original_features_list.pop()
                continue
                
            steps.append(("mapper", BooleanMapper()))
            
        if len(steps) > 0:
            col_pipeline = Pipeline(steps)
            transformers.append((f"col_{col_name}", col_pipeline, [col_name]))
        else:
            transformers.append((f"col_{col_name}", "passthrough", [col_name]))
            
    if len(transformers) == 0:
        raise ValueError("No feature columns were included in the preprocessing pipeline")
        
    preprocessor = ColumnTransformer(transformers)
    
    le = None
    if problem_type in ["classification", "binary_classification"]:
        le = LabelEncoder()
        y = pd.Series(le.fit_transform(y), index=y.index)
        
    X_train, X_test, y_train, y_test = train_test_split(
        X[original_features_list], 
        y, 
        test_size=0.2, 
        random_state=42
    )
    
    preprocessor.fit(X_train)
    X_train_trans = preprocessor.transform(X_train)
    
    # Extract feature names out
    feature_names_out = []
    for name, trans, cols in preprocessor.transformers_:
        if trans == "drop":
            continue
        if name == "remainder" and trans == "drop":
            continue
            
        if hasattr(trans, "get_feature_names_out"):
            try:
                names = trans.get_feature_names_out(cols).tolist()
                feature_names_out.extend(names)
            except Exception:
                feature_names_out.extend(cols)
        elif trans == "passthrough":
            feature_names_out.extend(cols)
        else:
            if hasattr(trans, "steps"):
                last_step = trans.steps[-1][1]
                if hasattr(last_step, "get_feature_names_out"):
                    try:
                        names = last_step.get_feature_names_out(cols).tolist()
                        feature_names_out.extend(names)
                        continue
                    except Exception:
                        pass
                        
            if len(cols) == 1:
                if any("extractor" in step_name for step_name, _ in getattr(trans, "steps", [])):
                    col = cols[0]
                    feature_names_out.extend([f"{col}_year", f"{col}_month", f"{col}_day", f"{col}_dayofweek", f"{col}_is_weekend"])
                else:
                    feature_names_out.extend(cols)
            else:
                feature_names_out.extend([f"{c}_trans" for c in cols])
                
    # Save pipeline bundle
    pipeline_id = str(uuid.uuid4())
    pipeline_dir = BASE_DIR / "storage" / "users" / str(user_id) / "pipelines"
    pipeline_dir.mkdir(parents=True, exist_ok=True)
    pipeline_path = pipeline_dir / f"{pipeline_id}.joblib"
    
    bundle = {
        "pipeline_id": pipeline_id,
        "preprocessor": preprocessor,
        "target_column": target_column,
        "problem_type": problem_type,
        "target_encoder": le,
        "feature_names_out": feature_names_out,
        "original_features": original_features_list,
        "pipeline_config": pipeline_config
    }
    joblib.dump(bundle, pipeline_path)
    
    processed_shape = X_train_trans.shape
    
    class_distribution = {}
    if problem_type in ["classification", "binary_classification"] and le is not None:
        unique, counts = np.unique(y_train, return_counts=True)
        class_distribution = {str(le.inverse_transform([int(u)])[0]): int(c) for u, c in zip(unique, counts)}
        
    return {
        "processed_shape": [int(processed_shape[0]), int(processed_shape[1])],
        "feature_names": feature_names_out,
        "class_distribution": class_distribution,
        "pipeline_id": pipeline_id
    }
