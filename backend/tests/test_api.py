import json
import time

from tests.conftest import make_pdf

PAGES = [
    "Introduction. This handbook describes the company vacation policy. Employees receive twenty five days of paid leave each year.",
    "Remote work. Staff may work from home up to three days per week with manager approval. Equipment is reimbursed up to 500 dollars.",
]


def upload(client, auth, name="handbook.pdf", pages=PAGES):
    res = client.post("/api/documents/upload", headers=auth, files={"file": (name, make_pdf(pages), "application/pdf")})
    assert res.status_code == 202, res.text
    doc = res.json()
    for _ in range(50):
        doc = client.get(f"/api/documents/{doc['id']}", headers=auth).json()
        if doc["status"] != "processing":
            break
        time.sleep(0.1)
    return doc


def parse_sse(text: str):
    events = []
    for block in text.strip().split("\n\n"):
        lines = block.split("\n")
        events.append((lines[0].removeprefix("event: "), json.loads(lines[1].removeprefix("data: "))))
    return events


def test_auth_required(client):
    assert client.get("/api/documents").status_code == 401
    assert client.get("/api/chats").status_code == 401


def test_login_and_me(client):
    client.post("/api/auth/register", json={"email": "a@example.com", "password": "password123"})
    bad = client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong-password"})
    assert bad.status_code == 401
    ok = client.post("/api/auth/login", json={"email": "a@example.com", "password": "password123"})
    token = ok.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == "a@example.com"


def test_upload_rejects_non_pdf(client, auth):
    res = client.post("/api/documents/upload", headers=auth, files={"file": ("x.txt", b"hello", "text/plain")})
    assert res.status_code == 400
    res = client.post("/api/documents/upload", headers=auth, files={"file": ("x.pdf", b"not a pdf", "application/pdf")})
    assert res.status_code == 400


def test_upload_processes_document(client, auth):
    doc = upload(client, auth)
    assert doc["status"] == "ready"
    assert doc["page_count"] == 2
    assert doc["chunk_count"] >= 2
    assert len(client.get("/api/documents", headers=auth).json()) == 1
    file = client.get(f"/api/documents/{doc['id']}/file", headers=auth)
    assert file.headers["content-type"] == "application/pdf"


def test_chat_returns_answer_with_page_reference(client, auth):
    doc = upload(client, auth)
    chat = client.post("/api/chats", headers=auth, json={"document_id": doc["id"]}).json()

    res = client.post(f"/api/chats/{chat['id']}/messages", headers=auth, json={"question": "How many days can staff work from home?"})
    events = parse_sse(res.text)
    names = [e[0] for e in events]
    assert names[0] == "user_message" and "sources" in names and "token" in names and names[-1] == "done"

    done = events[-1][1]
    assert done["sources"][0]["page"] == 2  # remote-work text lives on page 2
    assert done["sources"][0]["filename"] == "handbook.pdf"

    history = client.get(f"/api/chats/{chat['id']}", headers=auth).json()
    assert [m["role"] for m in history["messages"]] == ["user", "assistant"]
    assert history["title"].startswith("How many days")
    assert history["messages"][1]["sources"][0]["page"] == 2


def test_followup_uses_history(client, auth):
    doc = upload(client, auth)
    chat = client.post("/api/chats", headers=auth, json={"document_id": doc["id"]}).json()
    for q in ["What is the vacation policy?", "And how much leave is that?"]:
        res = client.post(f"/api/chats/{chat['id']}/messages", headers=auth, json={"question": q})
        assert parse_sse(res.text)[-1][0] == "done"
    assert len(client.get(f"/api/chats/{chat['id']}/messages", headers=auth).json()) == 4


def test_users_cannot_see_each_others_data(client, auth):
    doc = upload(client, auth)
    other = client.post("/api/auth/register", json={"email": "other@example.com", "password": "password123"})
    other_h = {"Authorization": f"Bearer {other.json()['access_token']}"}
    assert client.get(f"/api/documents/{doc['id']}", headers=other_h).status_code == 404
    assert client.post("/api/chats", headers=other_h, json={"document_id": doc["id"]}).status_code == 404
    # search across "all documents" for the other user must not leak
    chat = client.post("/api/chats", headers=other_h, json={}).json()
    res = client.post(f"/api/chats/{chat['id']}/messages", headers=other_h, json={"question": "vacation policy"})
    done = parse_sse(res.text)[-1][1]
    assert done["sources"] == []


def test_delete_document_removes_vectors(client, auth):
    doc = upload(client, auth)
    assert client.delete(f"/api/documents/{doc['id']}", headers=auth).status_code == 204
    chat = client.post("/api/chats", headers=auth, json={}).json()
    res = client.post(f"/api/chats/{chat['id']}/messages", headers=auth, json={"question": "vacation policy"})
    assert parse_sse(res.text)[-1][1]["sources"] == []


def test_rename_and_delete_chat(client, auth):
    chat = client.post("/api/chats", headers=auth, json={}).json()
    assert client.patch(f"/api/chats/{chat['id']}", headers=auth, json={"title": "Renamed"}).json()["title"] == "Renamed"
    assert client.delete(f"/api/chats/{chat['id']}", headers=auth).status_code == 204
    assert client.get(f"/api/chats/{chat['id']}", headers=auth).status_code == 404


def test_scanned_pdf_fails_gracefully(client, auth):
    doc = upload(client, auth, name="blank.pdf", pages=[""])
    assert doc["status"] == "failed"
    assert "extractable text" in doc["error"]


def test_deleting_document_deletes_its_chats(client, auth):
    doc = upload(client, auth)
    chat = client.post("/api/chats", headers=auth, json={"document_id": doc["id"]}).json()
    client.delete(f"/api/documents/{doc['id']}", headers=auth)
    assert client.get(f"/api/chats/{chat['id']}", headers=auth).status_code == 404
