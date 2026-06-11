import os
import sys
import traceback
from pathlib import Path

# Add Backend directory to Python path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import FastAPI, Request, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.security import get_current_user
from app.core.database import create_tables

app = FastAPI(title="PredicX AutoML API", version="2.0.0", root_path="/api")

@app.on_event("startup")
def startup_event():
    create_tables()

from .routers import datasets, train, predict, auth, dashboard, preprocess

frontend_origin = os.getenv("FRONTEND_ORIGIN", "*")
allow_origins = [frontend_origin] if frontend_origin != "*" else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}

@app.exception_handler(Exception)
async def global_exception_handler(_: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error",
            "error": str(exc),
            "trace": traceback.format_exc(limit=2),
        },
    )

# Public Auth Router
app.include_router(auth.router)

# Protected Routers
app.include_router(dashboard.router, dependencies=[Depends(get_current_user)])
app.include_router(datasets.router, dependencies=[Depends(get_current_user)])
app.include_router(preprocess.router, dependencies=[Depends(get_current_user)])
app.include_router(train.router, dependencies=[Depends(get_current_user)], tags=["train"])
app.include_router(predict.router, dependencies=[Depends(get_current_user)], tags=["predict"])
