import pytest
import asyncio
from httpx import AsyncClient
from sqlalchemy import create_engine
from app.core.database import Base, get_db, sync_engine, SessionLocal
from app.main import app

# Ensure asyncio loop has proper scope
@pytest.fixture(scope="session")
def event_loop():
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
    yield loop
    loop.close()

@pytest.fixture(scope="function", autouse=True)
def test_db():
    # Create all tables on the test database
    Base.metadata.create_all(bind=sync_engine)
    yield
    # Close all sessions and dispose connection pools to prevent hangs on drop_all
    from sqlalchemy.orm import close_all_sessions
    from app.core.database import async_engine
    close_all_sessions()
    sync_engine.dispose()
    async_engine.sync_engine.dispose()
    # Drop all tables after each test to ensure isolation
    Base.metadata.drop_all(bind=sync_engine)

@pytest.fixture(scope="function")
def db_session():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()

@pytest.fixture(scope="function", autouse=True)
def override_get_db_dependency(db_session):
    def _get_db():
        try:
            yield db_session
        finally:
            pass
    app.dependency_overrides[get_db] = _get_db
    yield
    app.dependency_overrides.pop(get_db, None)

@pytest.fixture(scope="function")
async def client():
    try:
        from httpx import ASGITransport
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            yield ac
    except ImportError:
        async with AsyncClient(app=app, base_url="http://test") as ac:
            yield ac

@pytest.fixture(scope="function")
async def auth_headers(client):
    user_data = {"email": "testuser@example.com", "password": "securepassword123"}
    # Register user
    await client.post("/auth/register", json=user_data)
    # Login user
    response = await client.post("/auth/login", json=user_data)
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}

@pytest.fixture(scope="function")
def sample_csv():
    import pandas as pd
    import io
    import numpy as np
    
    np.random.seed(42)
    data = {
        "Age": np.random.randint(18, 70, size=50),
        "City": np.random.choice(["New York", "London", "Paris", "Tokyo"], size=50),
        "Salary": np.random.randint(30000, 150000, size=50),
        "Employed": np.random.choice([True, False], size=50),
        "Target": np.random.choice([0, 1], size=50)
    }
    df = pd.DataFrame(data)
    csv_buf = io.StringIO()
    df.to_csv(csv_buf, index=False)
    return "test_dataset.csv", csv_buf.getvalue().encode('utf-8')
