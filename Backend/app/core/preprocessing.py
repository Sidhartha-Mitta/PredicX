from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
import pandas as pd
import numpy as np

def build_preprocessor(num_cols, cat_cols):
    num_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="mean")),
        ("scaler", StandardScaler())
    ])

    cat_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("encoder", OneHotEncoder(handle_unknown="ignore"))
    ])

    return ColumnTransformer([
        ("num", num_pipeline, num_cols),
        ("cat", cat_pipeline, cat_cols)
    ])

def perform_dataset_operations(df: pd.DataFrame, target: str):
    original_rows = len(df)
    duplicate_rows = int(df.duplicated().sum())
    df = df.drop_duplicates().copy()

    object_cols = df.select_dtypes(include="object").columns.tolist()
    for col in object_cols:
        df[col] = df[col].map(lambda v: v.strip() if isinstance(v, str) else v)

    coerced_numeric_columns = []
    for col in object_cols:
        if col == target:
            continue
        non_null_count = int(df[col].notna().sum())
        if non_null_count == 0:
            continue
        converted = pd.to_numeric(df[col], errors="coerce")
        conversion_ratio = float(converted.notna().sum()) / float(non_null_count)
        if conversion_ratio >= 0.9:
            df[col] = converted
            coerced_numeric_columns.append(col)

    df = df.replace([np.inf, -np.inf], np.nan)

    report = {
        "rows_before": original_rows,
        "rows_after_deduplication": int(len(df)),
        "duplicate_rows_removed": duplicate_rows,
        "coerced_numeric_columns": coerced_numeric_columns
    }
    return df, report
