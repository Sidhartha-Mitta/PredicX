from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import upload, predict, train

app = FastAPI(title="PredicX", version="1.0.0")

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify your frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {"message": "Welcome to PredicX API"}

app.include_router(upload.router, tags=["upload"])
app.include_router(predict.router, tags=["predict"])
app.include_router(train.router, tags=["train"])