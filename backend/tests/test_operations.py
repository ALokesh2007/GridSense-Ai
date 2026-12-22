import pytest
from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.app.operations import AuthService, OperationsStore


@pytest.fixture
def client():
    with TestClient(create_app()) as test_client:
        yield test_client


def login(client: TestClient, role: str) -> dict:
    result = client.post("/api/auth/login", json={"username": role, "password": "grid-sense-local"})
    assert result.status_code == 200, result.text
    client.headers.update({"X-CSRF-Token": client.cookies.get("gridsense_csrf")})
    return result.json()


def test_operations_require_a_server_session(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/complaints").status_code == 401
    assert client.get("/api/ml/assets").status_code == 401


def test_login_sets_session_and_server_role_cannot_be_spoofed(client):
    profile = login(client, "consumer")
    assert profile["role"] == "consumer"
    assert client.get("/api/auth/me").json()["role"] == "consumer"
    assert client.get("/api/complaints").status_code == 403
    # Consumers cannot use the staff-only assistant, regardless of the body role.
    result = client.post("/api/chat", json={"question": "show staff review queue", "role": "admin"})
    assert result.status_code == 403


def test_consumer_can_create_and_only_sees_masked_pii(client):
    login(client, "consumer")
    result = client.post(
        "/api/complaints",
        json={
            "type": "Low voltage",
            "location": "Village A · Market road",
            "description": "Voltage drops every evening near the market; call 9876543210.",
            "service_number": "123456789012",
        },
    )
    assert result.status_code == 200
    body = result.json()
    assert body["reference"].startswith("C-")
    assert body["service_last4"] == "9012"
    assert "123456789012" not in result.text
    assert "9876543210" not in result.text
    mine = client.get("/api/complaints/mine")
    assert mine.status_code == 200
    assert any(item["id"] == body["id"] for item in mine.json()["items"])
    assert body["verification"] == "unverified"


def test_support_can_search_and_escalation_is_a_draft_only(client):
    login(client, "support")
    result = client.get("/api/complaints", params={"q": "market"})
    assert result.status_code == 200
    assert result.json()["items"]
    escalation = client.post(
        "/api/complaints/C-101/escalations",
        json={"draft": "Please review this report; the affected asset is not confirmed."},
    )
    assert escalation.status_code == 200
    body = escalation.json()
    assert body["sent"] is False
    assert body["public_message_sent"] is False
    assert body["review"]["verification"] == "unverified"


def test_technician_observation_is_not_confirmation(client):
    login(client, "technician")
    assert client.get("/api/field/tasks/mine").json()["count"] == 1
    rejected = client.post(
        "/api/field/tasks/INS-F12/notes",
        json={"note": "Restored", "verification": "confirmation"},
    )
    assert rejected.status_code == 422
    note = client.post(
        "/api/field/tasks/INS-F12/notes",
        json={"note": "Inspected transformer; voltage observation requires staff review.", "verification": "observation"},
    )
    assert note.status_code == 200
    assert note.json()["confirmation"] is False
    assert note.json()["restoration_confirmed"] is False
    status = client.post("/api/field/tasks/INS-F12/status", json={"status": "Inspection complete"})
    assert status.status_code == 200
    assert status.json()["restoration_confirmed"] is False


def test_manager_decision_is_a_review_decision_not_dispatch(client):
    login(client, "manager")
    queue = client.get("/api/reviews")
    assert queue.status_code == 200
    decision = client.post("/api/reviews/REV-F12/decision", json={"decision": "approve_review"})
    assert decision.status_code == 200
    body = decision.json()
    assert body["review"]["decision"] == "approve_review"
    assert body["crew_dispatched"] is False
    assert body["public_message_sent"] is False
    assert body["restoration_confirmed"] is False


def test_rbac_blocks_privileged_records_and_admin_reads_masked_audit(client):
    login(client, "technician")
    assert client.get("/api/reviews").status_code == 403
    assert client.get("/api/admin/users").status_code == 403
    login(client, "admin")
    users = client.get("/api/admin/users")
    assert users.status_code == 200
    assert all("password" not in item and "password_hash" not in item for item in users.json()["items"])
    audit = client.get("/api/admin/audit")
    assert audit.status_code == 200
    assert audit.json()["items"]


def test_mounted_ml_routes_require_staff_session(client):
    login(client, "consumer")
    assert client.get("/api/ml/assets").status_code == 403
    login(client, "engineer")
    result = client.get("/api/ml/assets")
    assert result.status_code == 200
    assert result.json()["simulated"] is True


def test_csrf_protects_cookie_authenticated_mutations(client):
    login(client, "consumer")
    client.headers.pop("X-CSRF-Token", None)
    rejected = client.post(
        "/api/complaints",
        json={"type": "Low voltage", "location": "Village A", "description": "Voltage drops in the evening."},
    )
    assert rejected.status_code == 403


def test_login_throttles_repeated_failures(client):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"username": "admin", "password": "wrong-pass"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "admin", "password": "wrong-pass"}).status_code == 429


def test_authorized_confirmation_requires_evidence_and_changes_state(client):
    login(client, "manager")
    missing = client.post(
        "/api/complaints/C-101/confirmation",
        json={"state": "confirmed_outage", "confirmation_source": "field inspection", "evidence_refs": ["FE-12"]},
    )
    assert missing.status_code == 422
    confirmed = client.post(
        "/api/complaints/C-101/confirmation",
        json={"state": "confirmed_outage", "confirmation_source": "authorised field inspection", "evidence_refs": ["FE-12"], "evidence_verified": True},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["complaint"]["verification"] == "authorized_confirmed"
    assert confirmed.json()["complaint"]["status"] == "Confirmed outage"
    assert confirmed.json()["public_message_sent"] is False


def test_observation_cannot_confirm_and_only_authorized_staff_can_confirm_task(client):
    login(client, "technician")
    denied = client.post(
        "/api/field/tasks/INS-F12/confirmation",
        json={"state": "confirmed_restoration", "confirmation_source": "technician note", "evidence_refs": ["FE-12"], "evidence_verified": True},
    )
    assert denied.status_code == 403
    login(client, "engineer")
    queue = client.get("/api/field/tasks/priority")
    assert queue.status_code == 200
    assert queue.json()["items"][0]["id"] == "INS-HOSP-01"
    assert queue.json()["items"][1]["id"] == "INS-LONG-02"
    confirmed = client.post(
        "/api/field/tasks/INS-F12/confirmation",
        json={"state": "confirmed_restoration", "confirmation_source": "authorised engineer evidence", "evidence_refs": ["FE-12"], "evidence_verified": True},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["restoration_confirmed"] is True


def test_operations_state_persists_in_configured_sqlite(tmp_path, monkeypatch):
    path = tmp_path / "operations.sqlite"
    monkeypatch.setenv("GRID_SENSE_OPERATIONS_DB", str(path))
    first = OperationsStore()
    actor = {"id": "USR-consumer", "role": "consumer", "display_name": "Consumer"}
    created = first.create_complaint(actor, {"type": "Meter issue", "location": "Village B", "description": "The meter display is not readable."})
    second = OperationsStore()
    assert second.get_complaint(created["id"])["description"] == "The meter display is not readable."


def test_session_token_hash_persists_without_persisting_plain_token(tmp_path, monkeypatch):
    path = tmp_path / "sessions.sqlite"
    monkeypatch.setenv("GRID_SENSE_SESSION_DB", str(path))
    first = AuthService()
    user = first.authenticate("admin", "grid-sense-local")
    token, _ = first.create_session(user)
    second = AuthService()
    assert second.resolve(token)["role"] == "admin"
    assert token.encode() not in path.read_bytes()
