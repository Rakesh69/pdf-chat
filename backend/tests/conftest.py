import os
import tempfile

# Configure BEFORE importing the app: offline providers + throwaway storage.
_tmp = tempfile.mkdtemp(prefix="pdfchat-test-")
os.environ.update(
    DATABASE_URL=f"sqlite:///{_tmp}/test.db",
    UPLOAD_DIR=f"{_tmp}/uploads",
    CHROMA_DIR=f"{_tmp}/chroma",
    LLM_PROVIDER="mock",
    EMBEDDING_PROVIDER="mock",
    AUTH_SECRET="test-secret-test-secret-test-secret-1234",
)

import pymupdf  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def make_pdf(pages: list[str]) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        page.insert_textbox(pymupdf.Rect(50, 50, 550, 780), text, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def auth(client):
    import uuid

    email = f"{uuid.uuid4().hex[:8]}@example.com"
    res = client.post("/api/auth/register", json={"email": email, "password": "supersecret1", "name": "Tester"})
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}
