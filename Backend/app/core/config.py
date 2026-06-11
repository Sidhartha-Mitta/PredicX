from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    DATABASE_URL: str
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    MLFLOW_TRACKING_URI: str = "http://localhost:5000"
    FRONTEND_ORIGIN: str = "http://localhost:5173"
    REDIS_URL: str = "redis://localhost:6379/0"
    STORAGE_PATH: str = "./storage"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
