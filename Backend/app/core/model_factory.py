from sklearn.linear_model import LogisticRegression, LinearRegression
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.svm import SVC

def get_model(model_name, problem_type):
    if problem_type not in {"classification", "regression"}:
        raise ValueError("Unsupported problem type. Use 'classification' or 'regression'.")

    if problem_type == "classification":
        models = {
            "logistic": LogisticRegression(),
            "rf": RandomForestClassifier(),
            "svm": SVC(probability=True)
        }
    else:
        models = {
            "linear": LinearRegression(),
            "rf": RandomForestRegressor()
        }

    if model_name not in models:
        raise ValueError(
            f"Unsupported model '{model_name}' for {problem_type}. "
            f"Allowed: {', '.join(sorted(models.keys()))}"
        )

    return models[model_name]
