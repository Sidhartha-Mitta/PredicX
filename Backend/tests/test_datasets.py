import pytest

pytestmark = pytest.mark.asyncio

async def test_upload_csv_success(client, auth_headers, sample_csv):
    filename, content = sample_csv
    files = {"file": (filename, content, "text/csv")}
    response = await client.post("/datasets/upload", files=files, headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert "dataset_id" in data
    assert data["row_count"] == 50
    assert data["column_count"] == 5

async def test_upload_invalid_file(client, auth_headers):
    files = {"file": ("test.txt", b"Age,Salary,Target\n25,50000,0\n30,80000,1", "text/plain")}
    response = await client.post("/datasets/upload", files=files, headers=auth_headers)
    assert response.status_code == 400

async def test_github_url_import(client, auth_headers):
    payload = {"url": "https://raw.githubusercontent.com/datasciencedojo/datasets/master/titanic.csv"}
    response = await client.post("/datasets/github", json=payload, headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert "dataset_id" in data
    assert data["name"] == "titanic.csv"

async def test_list_datasets_scoped(client, auth_headers, sample_csv):
    # Upload dataset as user 1
    filename, content = sample_csv
    files = {"file": (filename, content, "text/csv")}
    upload_resp = await client.post("/datasets/upload", files=files, headers=auth_headers)
    assert upload_resp.status_code == 200

    # Create & authenticate user 2
    user2_data = {"email": "user2@example.com", "password": "securepassword123"}
    await client.post("/auth/register", json=user2_data)
    login_resp = await client.post("/auth/login", json=user2_data)
    token2 = login_resp.json()["access_token"]
    headers2 = {"Authorization": f"Bearer {token2}"}

    # List datasets as user 2 - should be empty
    list_resp = await client.get("/datasets", headers=headers2)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 0

async def test_delete_dataset(client, auth_headers, sample_csv):
    # Upload
    filename, content = sample_csv
    files = {"file": (filename, content, "text/csv")}
    upload_resp = await client.post("/datasets/upload", files=files, headers=auth_headers)
    assert upload_resp.status_code == 200
    dataset_id = upload_resp.json()["dataset_id"]

    # Delete
    del_resp = await client.delete(f"/datasets/{dataset_id}", headers=auth_headers)
    assert del_resp.status_code == 200

    # Fetch - should be 404
    get_resp = await client.get(f"/datasets/{dataset_id}", headers=auth_headers)
    assert get_resp.status_code == 404
