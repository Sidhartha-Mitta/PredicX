from sklearn.metrics import accuracy_score, f1_score, mean_squared_error, r2_score

def evaluate(model, X_test, y_test, task):
    y_pred = model.predict(X_test)

    if task == "classification":
        return {
            "accuracy": accuracy_score(y_test, y_pred),
            "f1_score": f1_score(y_test, y_pred, average="weighted")
        }
    else:
        return {
            "rmse": mean_squared_error(y_test, y_pred, squared=False),
            "r2": r2_score(y_test, y_pred)
        }
