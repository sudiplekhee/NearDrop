from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_homepage():
    response = client.get("/")

    assert response.status_code == 200
    assert "NearDrop" in response.text
    assert 'href="/static/css/styles.css"' in response.text


def test_health():
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_status():
    response = client.get("/api/status")

    assert response.status_code == 200
    data = response.json()
    assert data["app"] == "NearDrop"
    assert data["phase"] == 1


def test_send_page():
    response = client.get("/send")

    assert response.status_code == 200
    assert "Send files" in response.text
    assert "file-input" in response.text


def test_receive_page():
    response = client.get("/receive")

    assert response.status_code == 200
    assert "Receive files" in response.text
    assert "session-code" in response.text


def test_session_lifecycle():
    created = client.post("/api/sessions", json={"sender_name": "Windows", "ttl_seconds": 60})
    assert created.status_code == 200
    payload = created.json()
    session_id = payload["session"]["id"]
    token = payload["pairing_token"]

    joined = client.post(
        f"/api/sessions/{session_id}/join",
        json={"pairing_token": token, "receiver_name": "iPhone"},
    )
    assert joined.status_code == 200
    assert joined.json()["receiver_name"] == "iPhone"

    approved = client.post(f"/api/sessions/{session_id}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"


def test_invalid_pairing_token():
    created = client.post("/api/sessions", json={"sender_name": "Windows"})
    session_id = created.json()["session"]["id"]
    joined = client.post(
        f"/api/sessions/{session_id}/join",
        json={"pairing_token": "x" * 32, "receiver_name": "Phone"},
    )
    assert joined.status_code == 403


def test_join_by_connection_code():
    created = client.post("/api/sessions", json={"sender_name": "Windows"})
    payload = created.json()
    code = payload["session"]["connection_code"]

    joined = client.post(
        "/api/sessions/join-by-code",
        json={"connection_code": code, "receiver_name": "iPhone"},
    )
    assert joined.status_code == 200
    assert joined.json()["receiver_name"] == "iPhone"
    assert joined.json()["receiver_token"]


def test_connection_code_is_one_time():
    created = client.post("/api/sessions", json={"sender_name": "Windows"})
    code = created.json()["session"]["connection_code"]
    first = client.post(
        "/api/sessions/join-by-code",
        json={"connection_code": code, "receiver_name": "iPhone"},
    )
    second = client.post(
        "/api/sessions/join-by-code",
        json={"connection_code": code, "receiver_name": "Second Phone"},
    )
    assert first.status_code == 200
    assert second.status_code == 403


def test_session_qr():
    created = client.post("/api/sessions", json={"sender_name": "Windows"})
    session_id = created.json()["session"]["id"]
    qr = client.get(
        f"/api/sessions/{session_id}/qr",
        params={"base_url": "https://near-drop.example"},
    )
    assert qr.status_code == 200
    assert qr.headers["content-type"].startswith("image/svg+xml")
