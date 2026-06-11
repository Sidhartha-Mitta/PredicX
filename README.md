# PredicX — Production AutoML SaaS Platform

![CI](https://github.com/Sidhartha-Mitta/PredicX/actions/workflows/ci.yml/badge.svg)
![Docker](https://img.shields.io/badge/docker-ready-blue)
![MLflow](https://img.shields.io/badge/mlflow-tracked-orange)
![PostgreSQL](https://img.shields.io/badge/db-postgresql-blue)
![DVC](https://img.shields.io/badge/data-dvc-purple)

PredicX is a secure, multi-tenant, production-ready AutoML SaaS platform orchestrating a full-lifecycle MLOps pipeline. By leveraging a high-performance stack composed of FastAPI, React, PostgreSQL, Redis, MLflow, and DVC, PredicX provides clean tenant isolation, automates features engineering, fits multiple ML candidate pipelines concurrently, registers optimal model versions, runs real-time and bulk inferences, and dynamically alerts administrators on statistical data drift. Docker Compose coordinates the containerized services behind an Nginx reverse gateway, delivering a robust enterprise environment.

---

## Architecture

```text
               +----------------------------------------+
               |              User Browser              |
               +-------------------+--------------------+
                                   |
                                   | (Port 80 HTTP)
                                   v
               +-------------------+--------------------+
               |           Nginx Gateway                |
               +-------+-----------+-----------+--------+
                       |           |           |
             (/)       |   (/api/) |           | (/mlflow/)
                       v           v           v
          +------------+--+  +-----+------+  +-+------------+
          |   Frontend    |  |   Backend  |  |  MLflow UI   |
          |  (React SPA)  |  |  (FastAPI) |  |   (Server)   |
          +---------------+  +-----+------+  +-----+--------+
                                   |               |
             +---------------------+---------------+-----+
             |                     |                     |
             v                     v                     v
      +------+------+       +------+------+       +------+------+
      | PostgreSQL  |       |    Redis    |       |   Storage   |
      | (Port 5432) |       | (Port 6379) |       | (S3/Volume) |
      +-------------+       +-------------+       +-------------+
```

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Backend** | FastAPI / Python 3.11 | High-performance, asynchronous ASGI backend server and REST APIs. |
| **Frontend** | React / TailwindCSS | Premium responsive glassmorphic User Interface with Recharts visualizations. |
| **Database** | PostgreSQL 15 | Relational database handling tenant metadata and MLflow parameters. |
| **ML Tracking** | MLflow | Experiment parameter tracking, performance metric logging, and Model Registry. |
| **Data Versioning** | DVC (Data Version Control) | Secure data pipeline versioning and input dataset lineage tracking. |
| **Drift Monitoring**| Scipy (KS-Test & Chi2) | Decile-based Kolmogorov-Smirnov (numeric) and PSI (categorical) drift detection. |
| **Cache/Queue** | Redis 7 | High-performance database caching and background task broker. |
| **Containerization**| Docker / Docker Compose | Isolated multi-service production container runtime configuration. |
| **CI/CD** | GitHub Actions | Automated lint checks, pytest test suite, image builds, and EC2 deployment. |
| **Cloud** | AWS (S3 / EC2) | Scalable hosting and persistent cloud object storage integration. |

---

## Features

* **Multi-Tenancy**: Complete workspace data isolation enforced at the database and directory level scoped strictly by authenticated JWT user identity.
* **Smart Preprocessing**: Automatically recommendations for optimal imputers, encoders, and scalers based on statistical datatype profiling.
* **AutoML Engine**: Concurrent candidate model training (up to 6 models for classification and regression) with automatic metrics comparison.
* **MLflow Tracking**: Complete lifecycle logging of runs, validation parameters, and graphical artifacts like Confusion Matrices and ROC Curves.
* **Model Registry**: Centralized staging promotion for champion models, enabling version control and rollbacks.
* **Data Drift Alerting**: Live decile monitoring comparing incoming inferences against training baselines using KS-tests and Population Stability Index (PSI).

---

## Quickstart

### Prerequisites
* Docker and Docker Compose installed
* Git

### Run in 3 commands
```bash
git clone https://github.com/Sidhartha-Mitta/PredicX
cd PredicX
cp .env.example .env    # Open .env and fill in your secure credentials
docker compose up --build
```

### Access

| Service | URL |
| :--- | :--- |
| **App** | [http://localhost](http://localhost) |
| **API Docs** | [http://localhost/api/docs](http://localhost/api/docs) |
| **MLflow UI** | [http://localhost/mlflow](http://localhost/mlflow) |

---

## Environment Variables

| Variable | Required | Description | Example |
| :--- | :--- | :--- | :--- |
| `POSTGRES_PASSWORD` | Yes | Root password for the PostgreSQL instance. | `super_secure_pass_123` |
| `SECRET_KEY` | Yes | Token signature secret key (Min 32 characters). | `9a8b7c6d5e4f3g2h1i0j9k8l7m6n5o4p` |
| `FRONTEND_ORIGIN` | Yes | CORS allowed hosts for backend responses. | `http://localhost` |
| `VITE_API_BASE_URL` | Yes | Root API entry point URL for Axios clients. | `http://localhost/api` |
| `AWS_ACCESS_KEY_ID` | No | Credentials for AWS S3 bucket cloud storage access. | `AKIAIOSFODNN7EXAMPLE` |
| `AWS_SECRET_ACCESS_KEY` | No | Secret key for AWS S3 bucket cloud storage access. | `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` |
| `S3_BUCKET_NAME` | No | AWS S3 storage destination for dataset backups. | `predicx-data-store` |

---

## API Reference

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Signup a new user. Returns user object and access token. |
| `POST` | `/auth/login` | Public | Authenticates user credentials. Returns JWT access token. |
| `GET` | `/auth/me` | JWT | Fetches profile and scopes of the active user session. |
| `POST` | `/datasets/upload` | JWT | Uploads a local CSV dataset file via multipart form. |
| `POST` | `/datasets/github` | JWT | Imports a CSV dataset directly from a public GitHub repository. |
| `GET` | `/datasets` | JWT | Lists all dataset profiles belonging to the authenticated user. |
| `GET` | `/datasets/{id}` | JWT | Retrieves column badges, preview rows, and statistical profiling. |
| `DELETE`| `/datasets/{id}` | JWT | Erases the dataset file from volume storage and deletes DB metadata. |
| `POST` | `/preprocess/recommend`| JWT | Identifies task target type and recommends imputation and encoding. |
| `POST` | `/preprocess/apply` | JWT | Saves dynamic column transformer configurations as `.joblib` files. |
| `POST` | `/train` | JWT | Trains all selected models concurrently, logging runs and artifacts to MLflow. |
| `GET` | `/experiments` | JWT | Lists experiments created by the active user. |
| `GET` | `/experiments/{id}/runs` | JWT | Lists runs and model evaluation metrics matching the experiment. |
| `POST` | `/experiments/{id}/retrain`| JWT | Re-executes training with hyperparameter value overrides. |
| `GET` | `/predict/models` | JWT | Lists models deployed by the authenticated user. |
| `POST` | `/predict/{model_id}` | JWT | Computes a real-time prediction for a single user-input record. |
| `POST` | `/predict/{model_id}/bulk`| JWT | Batch predictions + Kolmogorov-Smirnov and PSI data drift analysis. |
| `GET` | `/predict/download/{file}`| JWT | Securely downloads predictions CSV file outputs. |

---

## MLOps Pipeline

1. **Upload**: User uploads a CSV dataset or imports it from GitHub.
2. **DVC track**: The system adds the dataset file to DVC tracking, establishing data version lineage.
3. **Preprocess**: Schema parameters are automatically inferred. Users tune imputers, scalers, and encoders to generate a preprocessing pipeline.
4. **Train**: The system fits selected machine learning algorithms concurrently.
5. **MLflow log**: Parameters, metrics, confusion matrices, and ROC curves are logged to the MLflow tracking server.
6. **Registry**: The best-performing model is registered in the MLflow Model Registry and promoted to `Staging`.
7. **Predict**: Deployed champion models predict real-time inputs or batch-process files.
8. **Drift monitor**: Bulk inference datasets are statistically compared to training baselines to detect and alert on data drift.

---

## CI/CD

The continuous integration and deployment flow is configured in GitHub Actions to run on pushes and pull requests to the `main` branch. It consists of three jobs:
1. **test**: Spins up a PostgreSQL service container, installs dependencies, and runs the `pytest` test suite verifying auth, dataset, and training endpoints.
2. **build**: Rebuilds production-optimized Docker images for the Backend and Frontend services.
3. **deploy**: Accesses the production host via SSH to pull the latest changes and launch the updated stack using `docker compose`.

### Required GitHub Secrets
To activate automated deployments, add these credentials to your GitHub repository secrets:
* `EC2_HOST`: The public IP address or DNS domain of your production environment.
* `SSH_PRIVATE_KEY`: Private SSH key authorized to access the EC2 instance.

---

## Local Development (without Docker)

### 1. Backend Setup
Make sure you have `miniconda` or `python 3.10+` installed:
```bash
cd Backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run ASGI web server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
* API docs: `http://localhost:8000/docs`
* MLflow UI: `mlflow ui --backend-store-uri sqlite:///mlflow.db` (`http://localhost:5000`)

### 2. Frontend Setup
```bash
cd Frontend
npm install
npm run dev
```
* App URL: `http://localhost:5173`

---

## Project Structure

### Backend Layout
```text
Backend/
  app/
    core/
      database.py         # SQLAlchemy SQLite Engine & Session inject
      security.py         # Password hash (bcrypt) & JWT token handlers
    models/
      db_models.py        # Relational models schema (User, Dataset, Experiment, Run, Model)
    routers/
      auth.py             # User Register, Login, Profile endpoints
      dashboard.py        # Workspace totals & Recent runs metadata
      datasets.py         # CSV Upload, GitHub CSV fetch, DVC tracking, Stats profiler
      preprocess.py       # Preprocessing recommendations & column pipeline applies
      train.py            # AutoML loops, registry, hyperparameters retrain
      predict.py          # Model list, real-time predict, bulk predictions, PSI/KS drift analysis
    services/
      preprocessing.py    # Custom transformers, recommendations, applyColumnTransformer
    main.py               # fastapi ASGI init and routers mounting
  predicx.db              # Local SQLite database
  mlflow.db               # MLflow SQLite backed store
  requirements.txt        # python packages dependencies
```

### Frontend Layout
```text
Frontend/src/
  components/
    Navbar.jsx            # Dynamic sticky glassmorphism navigation header
    ProtectedRoute.jsx    # Session auth route guard wrapper
  pages/
    Login.jsx             # Premium glassmorphic login panel
    Register.jsx          # Premium glassmorphic registration panel
    Dashboard.jsx         # Summary cards grid and Recent Runs activity table
    Datasets.jsx          # sidebar list, upload dropzones, stats preview
    Preprocess.jsx        # preprocessing adjustments panel, shape comparisons
    Train.jsx             # AutoML training controllers and Recharts performance comparisons
    Experiments.jsx       # historical runs comparison charts and retrain configs modal
    Predict.jsx           # Deployed models selector, dynamic forms, bulk uploads, drift charts
  services/
    api.js                # Axios REST API interceptor and endpoint wrappers
  App.jsx                 # react routing structure and session manager
  index.css               # Global Tailwind CSS configurations & premium transparent scrollbars
```

---

## Screenshots

| Screen | Description |
| :--- | :--- |
| **Login / Register** | Glassmorphic interface for secure tenant workspace entry. |
| **Workspace Dashboard** | Overview of datasets, experiments, models, and recent pipeline executions. |
| **Datasets Profiler** | Drag-and-drop CSV uploader and detailed datatype profiling summary cards. |
| **Features Pipeline** | Preprocessing recommendation configurations with custom feature scaling and encoding. |
| **AutoML Console** | Multi-model candidate training loader and comparative metric dashboards. |
| **Predict & Drift Playground** | Dynamic input forms and Recharts distribution charts mapping statistical drift. |
