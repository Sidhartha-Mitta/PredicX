# PredicX Architecture Guide

## 1. Project Purpose

PredicX is a multi-user AutoML web application. A user can register, upload a CSV dataset, prepare a preprocessing pipeline, train several machine-learning candidates, compare their metrics, register the best model, and make single-record or batch predictions.

The application follows a **frontend → API → services/data stores** architecture. Docker Compose starts the services locally or on a server.

## 2. Architecture at a Glance

```text
                                      Browser
                                        |
                         HTTP :80     | React SPA + API calls
                                        v
                               Nginx gateway
                      /                 |                 \
                     v                  v                  v
            React frontend          FastAPI API         MLflow UI
            (static files)        (Python backend)    (tracking server)
                                      |      |               |
                                      |      |               |
                                      v      v               v
                                PostgreSQL  Local volume  PostgreSQL
                              app metadata  CSV/models   MLflow metadata
                              `predicx`     / artifacts    `mlflow`
```

### Docker services

| Service | Port | Responsibility |
| --- | ---: | --- |
| `nginx` | 80 | Public entry point; routes `/`, `/api/`, and `/mlflow/`. |
| `frontend` | 5173 host / 80 container | Builds and serves the React single-page app. |
| `backend` | 8000 | FastAPI REST API, authentication, dataset processing, ML training, predictions. |
| `postgres` | 5432 | Stores application metadata and a separate MLflow database. |
| `mlflow` | 5000 | Tracks experiments, parameters, metrics, model registry, and artifacts. |
| `redis` | 6379 | Starts as infrastructure, but current backend code does not use it yet. |

## 3. Repository/File Architecture

```text
PredicX/
├── Frontend/                       # React user interface
│   ├── src/
│   │   ├── pages/                  # Dashboard, datasets, preprocessing, training, prediction pages
│   │   ├── components/             # Reusable UI: charts, cards, navbar, route protection
│   │   ├── services/api.js         # Axios API client and all frontend API calls
│   │   ├── App.jsx                 # Routes, layouts, persisted UI session
│   │   └── store.js                # Zustand client state store
│   ├── package.json                # JavaScript dependencies/scripts
│   └── Dockerfile                  # Vite build, then Nginx static-file server
├── Backend/                        # FastAPI application
│   ├── app/
│   │   ├── main.py                 # App startup, middleware, routers, error handler
│   │   ├── routers/                # HTTP endpoints and workflow orchestration
│   │   ├── models/db_models.py     # SQLAlchemy database tables/relationships
│   │   ├── schemas/                # Pydantic request/response schemas
│   │   ├── services/               # Preprocessing, evaluation, model-related logic
│   │   ├── core/                   # Database, security, configuration, ML helpers
│   │   └── api/                    # Older/helper API modules
│   ├── tests/                      # Auth, dataset, training tests and DB fixtures
│   ├── requirements.txt            # Python dependencies
│   └── Dockerfile                  # Python image and Uvicorn server
├── docker-compose.yml              # Runs all services together
├── nginx.conf                      # Public reverse-proxy routing
├── init-postgres.sql               # Creates the MLflow database on first DB initialization
├── .env.example                    # Required environment-variable template
├── .github/workflows/ci.yml        # Test, image build, and EC2 deployment workflow
├── POSTGRESQL_NOTES.md             # PostgreSQL notes and example queries
└── ARCHITECTURE.md                 # This guide
```

## 4. Technologies Used

| Layer | Technologies | What they do here |
| --- | --- | --- |
| Frontend | React 19, React Router, Vite, Tailwind CSS | User interface, routing, build tooling, styling. |
| Client state/data | Axios, localStorage, Zustand | API requests, JWT/session storage, light client state. |
| Visualizations | Recharts, Lucide React | Metrics charts and UI icons. |
| Backend | Python 3.11, FastAPI, Uvicorn, Pydantic | REST endpoints, validation, ASGI server. |
| Authentication | bcrypt, PyJWT, OAuth2 bearer token pattern | Password hashing and JWT-based protected APIs. |
| ORM/database | SQLAlchemy, PostgreSQL 15, asyncpg, psycopg2 | Tables, relationships, sessions, sync/async connections. |
| Data processing | pandas, NumPy | Read, inspect, clean, and transform CSV data. |
| ML | scikit-learn, XGBoost, joblib | Preprocessing pipelines, model training, model persistence. |
| ML operations | MLflow, Matplotlib, Seaborn | Track runs/metrics, register models, save plots/artifacts. |
| Infrastructure | Docker, Docker Compose, Nginx | Containerization, local orchestration, reverse proxy. |
| Testing/CI | pytest, pytest-asyncio, HTTPX, GitHub Actions | API testing and build/deployment automation. |
| Configured infrastructure | Redis, DVC, AWS/S3 references | Present in Compose/docs or dataset code; see implementation status below. |

## 5. Request Flow: From Browser to Response

1. The browser opens the app at `http://localhost` (or a deployed domain).
2. Nginx receives the request.
3. Nginx sends `/` to the frontend, `/api/` to FastAPI, and `/mlflow/` to MLflow.
4. React renders a page and calls the API through `Frontend/src/services/api.js`.
5. Axios reads `predicx_jwt` from browser localStorage and adds `Authorization: Bearer <token>`.
6. FastAPI matches the endpoint in `Backend/app/routers/`.
7. For protected endpoints, `get_current_user` validates the JWT and loads the user from PostgreSQL.
8. The router validates input with Pydantic, calls data/ML code, reads or writes PostgreSQL/files/MLflow, and returns JSON.
9. Axios gives the response to React; React updates the screen, session state, charts, or notifications.

## 6. Authentication and Tenant Isolation Flow

```text
Register/Login form
      -> POST /api/auth/register or /api/auth/login
      -> FastAPI validates email/password
      -> bcrypt hashes or verifies password
      -> PostgreSQL reads/writes `users`
      -> PyJWT creates a signed access token
      -> React saves token in browser localStorage

Later protected request
      -> Axios adds Bearer token
      -> FastAPI decodes token
      -> API loads current user from PostgreSQL
      -> Router filters records by current user's ID
```

Tenant isolation is enforced in application queries, for example filtering datasets and models by `user_id`. File storage also uses user-scoped paths such as `storage/users/<user-id>/datasets`.

## 7. Dataset Workflow

```text
User uploads CSV or provides a GitHub CSV URL
      -> POST /api/datasets/upload or /api/datasets/github
      -> API validates/downloads the CSV
      -> Saves file under user-specific local storage
      -> Attempts `dvc add` tracking
      -> pandas reads CSV and calculates columns, statistics, preview, row/column counts
      -> PostgreSQL inserts a `datasets` record with file path and JSON metadata
      -> API returns dataset details and preview to React
```

The database stores dataset **metadata** and the file path. The raw CSV itself is stored in the backend storage volume, not inside PostgreSQL.

## 8. Preprocessing Workflow

```text
User selects dataset and target column
      -> POST /api/preprocess/recommend
      -> pandas loads the saved CSV
      -> preprocessing service inspects columns and returns suggested transformations

User confirms/edits configuration
      -> POST /api/preprocess/apply
      -> preprocessing service cleans/transforms data and builds pipeline bundle
      -> joblib saves pipeline under storage/users/<user-id>/pipelines
      -> API returns a pipeline ID for training
```

The saved preprocessing bundle is important: prediction reuses the same transformations and original feature list used during training.

## 9. Training and Model-Registration Workflow

```text
User selects candidate algorithms and starts training
      -> POST /api/train
      -> API checks user-owned dataset and saved preprocessing bundle
      -> pandas loads CSV; scikit-learn splits 80% training / 20% test
      -> Preprocessor transforms train/test features
      -> For each selected model:
           -> Fit scikit-learn or XGBoost model
           -> Compute classification or regression metrics
           -> MLflow logs parameters, metrics, tags, plots, and model artifact
           -> joblib saves local model bundle
           -> PostgreSQL stores a `runs` row
      -> API chooses best run by accuracy (classification) or R² (regression)
      -> PostgreSQL stores a `models` row for the selected best model
      -> MLflow registers the artifact in its model registry
      -> React displays metrics/results
```

### Candidate models

- Classification: Logistic Regression, Random Forest, XGBoost, Decision Tree, Gradient Boosting, SVM.
- Regression: Linear Regression, Random Forest, XGBoost, Decision Tree, Gradient Boosting, SVR.
- Classification metrics: accuracy, weighted F1, precision, recall, and ROC-AUC when applicable.
- Regression metrics: RMSE, MAE, and R².

## 10. Prediction and Drift-Check Workflow

```text
User chooses a registered model and enters one record or uploads a CSV
      -> POST /api/predict/{model_id} or /api/predict/{model_id}/bulk
      -> API verifies model belongs to current user
      -> Loads model bundle and preprocessing bundle with joblib
      -> Validates input features
      -> Applies preprocessing and calls model.predict(...)
      -> Returns predictions; bulk path produces downloadable result file
      -> Prediction code also compares distributions for drift-related metrics
```

## 11. Data Architecture

### PostgreSQL databases

One PostgreSQL server hosts two databases:

| Database | Stored data |
| --- | --- |
| `predicx` | Application users, datasets, experiments, runs, model metadata. |
| `mlflow` | MLflow's experiment/run/registry metadata. |

### Application table relationships

```text
users (1)
  ├── (*) datasets (1) ── (*) experiments
  ├── (*) experiments ── (*) runs ── (*) models
  ├── (*) runs
  └── (*) models
```

`datasets`, `runs`, and related records contain JSON fields for flexible metadata. Foreign keys use cascading deletion so dependent records do not remain orphaned.

### Persistent volumes

| Volume | Contents |
| --- | --- |
| `postgres_data` | PostgreSQL data files. |
| `storage_data` | Uploaded datasets, preprocessing bundles, trained model bundles, downloaded prediction results. |
| `mlruns_data` | MLflow artifacts such as plots and model artifacts. |

## 12. API Map

| Area | Main endpoints |
| --- | --- |
| Health | `GET /api/health` |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Dashboard | `GET /api/dashboard` |
| Datasets | Upload/GitHub import/list/get/delete under `/api/datasets` |
| Preprocessing | `POST /api/preprocess/recommend`, `POST /api/preprocess/apply` |
| Training | `POST /api/train`, experiment list/runs/retrain endpoints |
| Prediction | List models, single prediction, bulk prediction, download under `/api/predict` |

FastAPI generates interactive endpoint documentation at `/api/docs` when the stack is running.

## 13. Deployment and CI/CD Flow

```text
Developer pushes to `main` or opens a pull request
      -> GitHub Actions starts PostgreSQL service
      -> installs Python dependencies
      -> runs pytest API tests
      -> on successful `main` build, builds backend/frontend Docker images
      -> deploy job connects to configured EC2 host over SSH
      -> server pulls code and runs `docker compose up -d --build`
```

The CI workflow is located at `.github/workflows/ci.yml`.

## 14. Current Implementation Status

This distinction prevents confusion when explaining the project.

| Capability | Current code status |
| --- | --- |
| React/FastAPI/PostgreSQL/MLflow/Nginx/Docker | Implemented and wired together. |
| Local file/volume storage | Implemented and used for CSVs, pipelines, models, and MLflow artifacts. |
| JWT authentication and user-scoped records/files | Implemented. |
| Redis | Container and URL are configured, but no backend cache/queue client usage was found. |
| DVC | Dataset upload attempts to call `python -m dvc add`; the dependency/configuration is not in the checked Python requirements or repository files. Treat it as optional/incomplete until configured. |
| AWS S3 | Environment variables and documentation references exist, but no S3 client integration was found in the application code. |
| Background training queue | Training is handled inside the API request; Redis/Celery/RQ background execution is not implemented. |

## 15. What to Learn, in Order

### Phase 1: Understand the current project (1–2 days)

1. **HTTP and REST APIs** — methods, status codes, JSON, request/response bodies.
2. **React basics** — components, props, state, effects, React Router, forms.
3. **Python/FastAPI** — routes, dependency injection, Pydantic models, exception handling.
4. **PostgreSQL and SQLAlchemy** — tables, CRUD, foreign keys, joins, sessions, ORM models. Start with `POSTGRESQL_NOTES.md`.
5. **Docker Compose** — services, environment variables, ports, named volumes, logs.

### Phase 2: Understand the ML workflow (2–4 days)

1. **pandas and NumPy** — CSV loading, columns, missing values, DataFrames.
2. **scikit-learn** — train/test split, preprocessing, pipelines, classification, regression, metrics.
3. **joblib** — serializing and loading pipeline/model bundles.
4. **MLflow** — experiments, runs, params, metrics, artifacts, model registry.
5. **XGBoost** — basic estimator usage and important hyperparameters.

### Phase 3: Production skills (next)

1. **Security** — JWT expiry/secret management, CORS, password policy, input/file validation, authorization tests.
2. **Testing** — pytest fixtures, API testing with HTTPX, database test isolation.
3. **Nginx and deployment** — reverse proxies, HTTPS/TLS, container networking, logs.
4. **Async/background work** — Redis plus Celery, RQ, or FastAPI background tasks for long model-training jobs.
5. **Cloud storage and MLOps** — S3, DVC remote storage, backups, monitoring, model lifecycle.

## 16. High-Level Project Explanation

> PredicX is a Dockerized AutoML SaaS application. React provides the protected web interface, and Nginx routes requests to the frontend, FastAPI backend, and MLflow UI. FastAPI authenticates users using JWT, stores metadata in PostgreSQL through SQLAlchemy, saves data/model files in mounted storage, and uses pandas plus scikit-learn/XGBoost to train candidate models. MLflow tracks the training runs and registers the best model. The prediction APIs load the saved preprocessing and model bundles so users can run real-time or bulk inference on their own models.

## 17. Best Files to Read First

1. `docker-compose.yml` — all running services and connections.
2. `nginx.conf` — how browser routes reach each service.
3. `Frontend/src/App.jsx` and `Frontend/src/services/api.js` — UI routing and API calls.
4. `Backend/app/main.py` — FastAPI setup and protected routers.
5. `Backend/app/core/security.py` and `Backend/app/routers/auth.py` — authentication.
6. `Backend/app/models/db_models.py` and `Backend/app/core/database.py` — data model and database access.
7. `Backend/app/routers/datasets.py`, `preprocess.py`, `train.py`, and `predict.py` — the core product workflow.
8. `.github/workflows/ci.yml` — tests, image builds, and deployment.
