from sklearn.linear_model import LogisticRegression, LinearRegression
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.svm import SVC

def get_model(model_name, problem_type):
    if problem_type == "classification":
        return {
            "logistic": LogisticRegression(),
            "rf": RandomForestClassifier(),
            "svm": SVC(probability=True)
        }[model_name]

    else:
        return {
            "linear": LinearRegression(),
            "rf": RandomForestRegressor()
        }[model_name]
