import pytest

pytestmark = pytest.mark.asyncio

async def test_register_success(client):
    user_data = {"email": "register_success@example.com", "password": "securepassword123"}
    response = await client.post("/auth/register", json=user_data)
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"

async def test_register_duplicate_email(client):
    user_data = {"email": "duplicate@example.com", "password": "securepassword123"}
    # First signup
    response = await client.post("/auth/register", json=user_data)
    assert response.status_code == 200
    
    # Duplicate signup
    response_dup = await client.post("/auth/register", json=user_data)
    assert response_dup.status_code == 400
    assert "detail" in response_dup.json()

async def test_login_success(client):
    user_data = {"email": "login_success@example.com", "password": "securepassword123"}
    # Register
    reg_response = await client.post("/auth/register", json=user_data)
    assert reg_response.status_code == 200
    
    # Login
    login_response = await client.post("/auth/login", json=user_data)
    assert login_response.status_code == 200
    data = login_response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"

async def test_login_wrong_password(client):
    user_data = {"email": "wrong_pwd@example.com", "password": "securepassword123"}
    # Register
    reg_response = await client.post("/auth/register", json=user_data)
    assert reg_response.status_code == 200
    
    # Login with incorrect password
    login_data = {"email": "wrong_pwd@example.com", "password": "wrongpassword123"}
    login_response = await client.post("/auth/login", json=login_data)
    assert login_response.status_code == 401
    assert "detail" in login_response.json()

async def test_get_me_authenticated(client):
    user_data = {"email": "get_me@example.com", "password": "securepassword123"}
    # Register
    reg_response = await client.post("/auth/register", json=user_data)
    assert reg_response.status_code == 200
    token = reg_response.json()["access_token"]
    
    # Get profile
    headers = {"Authorization": f"Bearer {token}"}
    me_response = await client.get("/auth/me", headers=headers)
    assert me_response.status_code == 200
    assert me_response.json()["email"] == user_data["email"]

async def test_get_me_unauthenticated(client):
    me_response = await client.get("/auth/me")
    assert me_response.status_code == 401
