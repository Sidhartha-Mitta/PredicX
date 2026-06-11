import pytest
import mlflow

pytestmark = pytest.mark.asyncio

async def test_full_training_pipeline(client, auth_headers, sample_csv):
    # 1. Upload CSV
    filename, content = sample_csv
    files = {"file": (filename, content, "text/csv")}
    upload_resp = await client.post("/datasets/upload", files=files, headers=auth_headers)
    assert upload_resp.status_code == 200
    dataset_id = upload_resp.json()["dataset_id"]

    # 2. Recommend Pipeline Config
    rec_payload = {"dataset_id": dataset_id, "target_column": "Target"}
    rec_resp = await client.post("/preprocess/recommend", json=rec_payload, headers=auth_headers)
    assert rec_resp.status_code == 200
    rec_data = rec_resp.json()

    # 3. Apply Pipeline Config
    columns_config = []
    for col in rec_data["columns"]:
        col_cfg = {
            "name": col["name"],
            "detected_type": col["detected_type"],
            "exclude": col["exclude"]
        }
        if "recommended_imputer" in col:
            col_cfg["imputer"] = col["recommended_imputer"]
        if "recommended_scaler" in col:
            col_cfg["scaler"] = col["recommended_scaler"]
        if "recommended_encoder" in col:
            col_cfg["encoder"] = col["recommended_encoder"]
        if "recommended_vectorizer" in col:
            col_cfg["vectorizer"] = col["recommended_vectorizer"]
        if "recommended_action" in col:
            col_cfg["action"] = col["recommended_action"]
        columns_config.append(col_cfg)

    apply_payload = {
        "dataset_id": dataset_id,
        "target_column": "Target",
        "pipeline_config": {
            "problem_type": rec_data["problem_type"],
            "columns": columns_config
        }
    }
    apply_resp = await client.post("/preprocess/apply", json=apply_payload, headers=auth_headers)
    assert apply_resp.status_code == 200
    apply_data = apply_resp.json()
    pipeline_id = apply_data["pipeline_id"]

    # 4. Train Candidates
    train_payload = {
        "dataset_id": dataset_id,
        "pipeline_id": pipeline_id,
        "experiment_name": "Test_CI_Experiment",
        "target_column": "Target",
        "problem_type": "binary_classification",
        "models_to_train": ["LogisticRegression", "RandomForest", "XGBoost", "DecisionTree", "GradientBoosting", "SVM"]
    }
    train_resp = await client.post("/train", json=train_payload, headers=auth_headers)
    assert train_resp.status_code == 200
    
    train_data = train_resp.json()
    assert "experiment_id" in train_data
    assert "best_model_id" in train_data
    assert "best_model_name" in train_data
    assert len(train_data["results"]) > 0
    
    for result in train_data["results"]:
        assert result["status"] == "success"
        assert result["mlflow_run_id"] is not None
        assert len(result["metrics"]) > 0

    # 5. Check if MLflow experiment was created
    experiment = mlflow.get_experiment_by_name(f"1_Test_CI_Experiment")
    assert experiment is not None
    assert experiment.lifecycle_stage == "active"

async def test_training_unauthorized(client):
    train_payload = {
        "dataset_id": "dummy_dataset_id",
        "pipeline_id": "dummy_pipeline_id",
        "experiment_name": "Test_CI_Experiment",
        "target_column": "Target",
        "problem_type": "binary_classification",
        "models_to_train": ["LogisticRegression"]
    }
    train_resp = await client.post("/train", json=train_payload)
    assert train_resp.status_code == 401
