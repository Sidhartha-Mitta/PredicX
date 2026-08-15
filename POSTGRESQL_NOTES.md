# PostgreSQL Notes for PredicX

## 1. What is PostgreSQL?

PostgreSQL (often called **Postgres**) is an open-source relational database management system (RDBMS). It stores data in tables and uses SQL to create, read, update, and delete data.

It is more than a place to store rows: it provides transactions, constraints, indexes, relationships, JSON data support, user access control, backups, and reliable concurrent access.

**Simple interview answer:**

> PostgreSQL is an open-source, enterprise-grade relational database. It stores structured application data in related tables, protects consistency with transactions and constraints, and supports both relational data and flexible JSON data.

## 2. Why a Project Uses a Database

The frontend should not be the source of truth for important data. A database persists data after the server restarts and lets the backend safely query and update it.

In PredicX, PostgreSQL stores application metadata, not the uploaded CSV file contents or trained model files. CSVs and model artifacts are stored on disk (and can be backed by object storage); the database stores their paths, ownership, status, and related records.

## 3. PostgreSQL Concepts Used Here

| Concept | Meaning | PredicX example |
| --- | --- | --- |
| Database | Named collection of tables | `predicx` is the main application database. |
| Table | Rows of one entity type | `users`, `datasets`, `experiments`, `runs`, and `models`. |
| Primary key | Unique identifier for each row | `users.id`, `experiments.id`, etc. |
| Foreign key | Link from one table to another | `experiments.dataset_id` points to `datasets.id`. |
| One-to-many relationship | One row owns many related rows | One user can own many datasets and experiments. |
| `CASCADE` delete | Delete child records when the parent is deleted | Deleting a dataset deletes its experiments. |
| UUID | Globally unique identifier | `datasets.id` uses a UUID. |
| JSON | Structured key-value/array data in one column | Run metrics and parameters are JSON. |
| Timestamp | Records when something happened | Every main table has `created_at`. |
| Index | Speeds up lookups | Primary keys and selected fields such as `users.email` are indexed. |
| Transaction | All-or-nothing group of changes | SQLAlchemy commits successful changes or rolls back failures. |
| Connection pool | Reuses database connections | Backend engines have `pool_size=10` and `max_overflow=20`. |

## 3A. Essential SQL Concepts

### DDL and DML

- **DDL (Data Definition Language)** defines structure: `CREATE`, `ALTER`, `DROP`.
- **DML (Data Manipulation Language)** works with rows: `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
- **DCL (Data Control Language)** manages permissions: `GRANT`, `REVOKE`.
- **TCL (Transaction Control Language)** controls transactions: `BEGIN`, `COMMIT`, `ROLLBACK`.

### Query clauses

| Clause | Purpose |
| --- | --- |
| `SELECT` | Choose columns to return. |
| `FROM` | Choose table(s) to read. |
| `WHERE` | Filter rows. |
| `JOIN` | Combine related rows from tables. |
| `GROUP BY` | Create groups before aggregation. |
| `HAVING` | Filter grouped/aggregated results. |
| `ORDER BY` | Sort returned rows. |
| `LIMIT` | Restrict number of rows returned. |

### Important safety rules

- Use placeholders/SQLAlchemy parameters for user input; never build SQL with string concatenation.
- Hash passwords before storing them; this project stores `password_hash`, not plaintext passwords.
- Use transactions for related changes so partial writes are not saved.
- Do not run `DROP`, `DELETE`, or `UPDATE` on production data without a precise `WHERE` clause and a backup.
- Application code should use the least-privileged database user; never expose database credentials in frontend code.

## 3B. SQL Query Examples for PredicX

Run these after opening the Postgres shell:

```bash
docker compose exec postgres psql -U predicx -d predicx
```

### Inspect databases and tables

```sql
-- psql meta-commands (these start with a backslash)
\l
\c predicx
\dt
\d users
\d datasets
```

### Read data: `SELECT`

```sql
-- All users; avoid selecting password_hash in real application code.
SELECT id, email, created_at
FROM users
ORDER BY created_at DESC;

-- Datasets owned by a specific user.
SELECT id, name, row_count, column_count, source, created_at
FROM datasets
WHERE user_id = 1
ORDER BY created_at DESC;

-- Most recent successful runs with their experiment name.
SELECT runs.id, experiments.name AS experiment_name,
       runs.model_name, runs.status, runs.created_at
FROM runs
JOIN experiments ON experiments.id = runs.experiment_id
WHERE runs.status = 'success'
ORDER BY runs.created_at DESC
LIMIT 10;
```

### Aggregate data: `COUNT`, `GROUP BY`, `HAVING`

```sql
-- Number of datasets per user.
SELECT user_id, COUNT(*) AS dataset_count
FROM datasets
GROUP BY user_id
ORDER BY dataset_count DESC;

-- Users that have created more than two experiments.
SELECT user_id, COUNT(*) AS experiment_count
FROM experiments
GROUP BY user_id
HAVING COUNT(*) > 2;
```

### Create data: `INSERT`

Normally the FastAPI application and SQLAlchemy create records. This example is only for learning in a local database.

```sql
INSERT INTO users (email, password_hash)
VALUES ('learner@example.com', 'example-hash-not-a-real-password')
RETURNING id, email, created_at;
```

`RETURNING` is a useful PostgreSQL feature: it returns inserted or changed rows immediately. The application's UUID columns are generated by Python/SQLAlchemy, so database console inserts into `datasets` should supply a valid UUID and all required fields.

### Change data: `UPDATE`

```sql
-- Mark one experiment as successful.
UPDATE experiments
SET status = 'success'
WHERE id = 1
RETURNING id, name, status;
```

### Remove data: `DELETE`

```sql
-- Delete only a specific dataset. Its linked experiments are deleted
-- because the schema uses ON DELETE CASCADE.
DELETE FROM datasets
WHERE id = '11111111-1111-1111-1111-111111111111'
RETURNING id, name;
```

### JSON data

`runs.metrics_json`, `runs.params_json`, and `datasets.columns_json` hold JSON. PostgreSQL's `->>` extracts a JSON value as text.

```sql
-- Show a metric named accuracy from each run when it exists.
SELECT id, model_name, metrics_json ->> 'accuracy' AS accuracy
FROM runs
WHERE metrics_json ? 'accuracy'
ORDER BY created_at DESC;
```

### Transactions

```sql
BEGIN;

UPDATE models
SET promoted_to_production = false
WHERE user_id = 1;

UPDATE models
SET promoted_to_production = true
WHERE id = 42 AND user_id = 1;

COMMIT;
-- Use ROLLBACK instead of COMMIT if you need to cancel the changes.
```

This transaction pattern is useful when exactly one model should be production-ready for a user. The current model schema permits the flag; enforcing that rule at database level would require an additional constraint or partial unique index.

## 4. What PostgreSQL Does in This Project

### Application database: `predicx`

The FastAPI backend connects through SQLAlchemy:

- Async URL: `postgresql+asyncpg://...`.
- Sync URL: derived as `postgresql://...` for existing synchronous routes.
- SQLAlchemy creates the schema at application startup with `Base.metadata.create_all(...)`.
- Tests create tables before each test and drop them afterwards for isolation.

### Main tables

| Table | Purpose | Important fields |
| --- | --- | --- |
| `users` | Accounts and authentication data | email, password hash, created time |
| `datasets` | Metadata for uploaded/imported datasets | UUID, owner, file path, column metadata, row/column counts |
| `experiments` | Training experiment setup and status | owner, dataset, target column, problem type, status |
| `runs` | Individual model-training run results | MLflow run ID, model name, metrics JSON, params JSON, status |
| `models` | Registered trained model metadata | run, owner, model path, best/production flags |

### MLflow database: `mlflow`

The Docker setup also creates a separate `mlflow` database in the same PostgreSQL server. MLflow uses it as its backend store for experiment/run metadata, while artifacts are stored in the mounted `/mlruns` volume.

### Infrastructure

- Docker runs `postgres:15-alpine` and exposes port `5432`.
- A named Docker volume, `postgres_data`, keeps database data when containers restart.
- The health check waits for `pg_isready` before starting services that need the database.
- `init-postgres.sql` creates the separate `mlflow` database during first initialization.

## 5. How Data Flows

1. A user registers; a row is inserted into `users`.
2. The user uploads a CSV; the file is saved to storage and its metadata is inserted into `datasets`.
3. The user starts training; an `experiments` row records the requested configuration.
4. Training creates `runs` records with parameters, metrics, and status; MLflow stores detailed tracking data in its own database.
5. A selected trained model is recorded in `models`, including the file path and production status.

User IDs on related records implement tenant scoping: backend queries use the authenticated user to access only that user's data. Foreign keys and cascade rules prevent orphaned related rows.

## 6. Why PostgreSQL Was a Good Choice

1. **Strong data integrity**: primary keys, foreign keys, `NOT NULL`, unique email, and transactions keep metadata consistent.
2. **Good fit for related data**: users, datasets, experiments, runs, and models have clear relations.
3. **JSON support**: metrics, hyperparameters, and column metadata are naturally semi-structured.
4. **Reliable concurrency**: multiple API requests and ML tasks can safely access data.
5. **Mature ecosystem**: SQLAlchemy, FastAPI drivers, Docker images, and MLflow work well with PostgreSQL.
6. **Room to grow**: PostgreSQL can later support more advanced indexes, JSON queries, analytics, full-text search, and reporting without changing databases.

**Project-specific answer:**

> PredicX uses PostgreSQL because it needs reliable relationships between users, datasets, experiments, runs, and models. It also stores flexible metadata such as metrics and parameters as JSON, and it provides a production-ready backend store for MLflow.

## 7. PostgreSQL vs MySQL

| Area | PostgreSQL | MySQL |
| --- | --- | --- |
| Main strength | Feature-rich, standards-oriented relational database | Widely used, simple operational choice for many web workloads |
| Relationships/transactions | Excellent | Excellent with InnoDB |
| JSON | Rich JSON querying and indexing capabilities | Supports JSON, with a different feature set and syntax |
| Advanced SQL | Strong support for complex queries and data types | Good SQL support; advanced behavior can differ by version |
| Extensibility | Custom types, extensions, advanced indexes | More limited extensibility |
| UUID handling in this code | Native PostgreSQL UUID dialect type is used | Would need a portable UUID representation or a MySQL-specific type |
| MLflow backend | Supported by current project configuration | Can be used, but requires different driver, URL, service, and migration work |

Neither database is universally better. MySQL is a valid choice when the team already operates MySQL or the organization standardizes on it. PostgreSQL is preferred here because the project benefits from rich relational guarantees, JSON-oriented metadata, and MLflow compatibility.

## 8. Can PredicX Be Converted to MySQL?

Yes. The application uses SQLAlchemy ORM for most database access, so the business logic is mostly database-portable. This is a **moderate migration**, not a full rewrite.

Required work:

1. Replace the PostgreSQL Docker service, volume path, health check, and initialization script with MySQL equivalents.
2. Replace PostgreSQL driver dependencies (`asyncpg`, `psycopg2-binary`) with MySQL-compatible sync and async drivers.
3. Change `DATABASE_URL` and the code that derives the synchronous URL.
4. Replace `sqlalchemy.dialects.postgresql.UUID` with a portable UUID type/representation compatible with MySQL.
5. Configure MLflow with a MySQL backend-store URI and its required driver.
6. Export and migrate existing data, then run all tests and verify MLflow tracking.

The PostgreSQL-specific pieces today are limited: the database URLs/drivers, Docker setup, `init-postgres.sql`, and the PostgreSQL `UUID` import. No custom raw PostgreSQL queries were found in the application routes.

## 9. PostgreSQL Level Used in PredicX

This project uses PostgreSQL at a **beginner to lower-intermediate application level**.

### You should know now

- Basic SQL: `CREATE TABLE`, `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
- Data types: integer, text/varchar, boolean, timestamp, UUID, JSON.
- Primary keys, foreign keys, unique constraints, indexes, and `ON DELETE CASCADE`.
- Joins and one-to-many relationships.
- Transactions: commit on success and rollback on failure.
- Connection strings, environment variables, Docker volumes, and database backups.
- How SQLAlchemy models map Python classes to database tables.

### You do not need yet

- Query planner analysis with `EXPLAIN ANALYZE`.
- Replication, high availability, sharding, partitioning, or logical decoding.
- Stored procedures, triggers, custom extensions, or row-level security.
- Advanced full-text search or performance tuning.

## 10. One-Day Learning Plan

| Time | Learn and practice |
| --- | --- |
| Hour 1 | RDBMS basics, databases, tables, rows, columns, SQL vocabulary |
| Hours 2-3 | Write CRUD queries against `users` and `datasets` |
| Hour 4 | Primary keys, foreign keys, joins, and cascading deletes |
| Hour 5 | UUID, JSON, timestamps, indexes, and constraints |
| Hour 6 | Read `Backend/app/models/db_models.py` and map every model to its table |
| Hour 7 | Read `Backend/app/core/database.py` and understand URLs, engines, sessions, and pooling |
| Hour 8 | Read `docker-compose.yml`; start the stack and inspect tables with `psql` if Docker is available |

Useful commands after starting Docker:

```bash
docker compose exec postgres psql -U predicx -d predicx
\dt
\d users
SELECT * FROM users;
```

## 11. Short Answers to Remember

**What is PostgreSQL?**  
PostgreSQL is an open-source relational database that stores structured data in tables and ensures correctness through SQL, relationships, constraints, and transactions.

**Why is PostgreSQL used in PredicX?**  
It reliably stores user, dataset, experiment, run, and model metadata; supports related data and JSON metadata; and acts as the MLflow backend store.

**What is the PostgreSQL level in this project?**  
Beginner to lower-intermediate. It uses normal tables, relationships, UUIDs, JSON, indexes, timestamps, Docker configuration, and SQLAlchemy—not advanced database administration or tuning.

**Can it be changed to MySQL?**  
Yes. Most ORM code will remain, but drivers, URLs, the Docker/init setup, UUID mapping, MLflow configuration, and existing data must be migrated and tested.

**Why PostgreSQL instead of MySQL?**  
Both can work. PostgreSQL is a strong fit here because of its rich relational features, flexible JSON support, reliable concurrent access, and mature MLflow integration.

## 12. Project Files to Review

- `Backend/app/models/db_models.py` — tables, columns, UUID, JSON, relationships, cascades.
- `Backend/app/core/database.py` — database URLs, sync/async engines, connection pools, sessions.
- `docker-compose.yml` — PostgreSQL container, health check, storage volume, backend and MLflow connections.
- `init-postgres.sql` — separate MLflow database creation.
- `Backend/tests/conftest.py` — test table creation and cleanup.
