from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from sqlalchemy.orm import Session

from app import email_service
from app.models.task import Task
from app.models.user import User
from app.routers import auth
from app.scheduling import send_due
from app.tokens import hash_token

TASK = {
    "title": "Plan",
    "start": "2027-01-31T08:30:00Z",
    "end": "2027-01-31T09:00:00Z",
    "time_zone": "Europe/Warsaw",
    "repeat": "monthly",
    "occurrences": 3,
}


def test_series_preserves_local_time_and_truncates(authenticated_client):
    client = authenticated_client
    first = client.post("/api/tasks", json=TASK)
    assert first.status_code == 201
    tasks = client.get("/api/tasks").json()
    assert {t["series_id"] for t in tasks} == {first.json()["series_id"]}
    assert first.json()["series_id"]
    assert [datetime.fromisoformat(t["start"]).strftime("%m-%d %H:%M") for t in tasks] == [
        "01-31 08:30", "02-28 08:30", "03-31 07:30"
    ]
    assert client.delete(f"/api/tasks/{tasks[1]['id']}?following=true").status_code == 204
    assert client.get("/api/tasks").json() == tasks[:1]


@pytest.mark.parametrize("changes", [
    {"time_zone": "Missing/Zone"}, {"occurrences": 53}, {"occurrences": 1},
    {"repeat": None}, {"reminder_minutes": -10},
])
def test_invalid_series_never_partially_saved(authenticated_client, changes):
    assert authenticated_client.post("/api/tasks", json={**TASK, **changes}).status_code == 422
    assert authenticated_client.get("/api/tasks").json() == []


def due_task():
    now = datetime.now(timezone.utc)
    return {
        "title": "Due soon", "reminder_minutes": 15,
        "start": (now + timedelta(minutes=10)).isoformat(),
        "end": (now + timedelta(minutes=45)).isoformat(),
    }


def test_worker_lock_and_reminder_lifecycle(authenticated_client, monkeypatch, test_db_engine):
    client = authenticated_client
    sent = []
    monkeypatch.setattr(email_service, "send_reminder", lambda *args: sent.append(args))
    task = client.post("/api/tasks", json=due_task(), headers={"X-Client-Region": "PL"}).json()
    with Session(test_db_engine) as db:
        db.get(Task, UUID(task["id"]), with_for_update=True)
        send_due()
        assert not sent
    send_due()
    send_due()
    assert len(sent) == 1
    assert sent[0][1:] == ("Due soon", "pl")
    # Older clients omit the optional field when moving a task.
    data = due_task()
    del data["reminder_minutes"]
    response = client.put("/api/tasks/" + task["id"], json=data)
    assert response.json()["reminder_minutes"] == 15
    client.put("/api/tasks/" + task["id"], json={**data, "completed": True})
    send_due()
    assert len(sent) == 1


def test_reminder_retries_later(authenticated_client, monkeypatch, test_db_engine):
    def offline(*args):
        raise OSError("SMTP offline")

    monkeypatch.setattr(email_service, "send_reminder", offline)
    task = authenticated_client.post("/api/tasks", json=due_task()).json()
    send_due()
    with Session(test_db_engine) as db:
        saved = db.get(Task, UUID(task["id"]))
        assert datetime.now(timezone.utc) < saved.remind_at < saved.start


@pytest.fixture
def recovery_user(test_db_engine, test_user_session):
    email = f"recover-{uuid4()}@example.com"
    with Session(test_db_engine) as db:
        user = db.get(User, test_user_session["user_id"])
        user.email = email
        db.commit()
    return email


def test_recovery_revokes_other_sessions_and_is_single_use(
    authenticated_client, recovery_user, monkeypatch, test_user_session, test_db_engine
):
    client = authenticated_client
    mails = []
    monkeypatch.setattr(auth, "send_reset_email", lambda *args: mails.append(args))
    request = {"email": recovery_user}
    unknown = client.post("/api/auth/recover", json={"email": f"{uuid4()}@example.com"})
    response = client.post("/api/auth/recover", json=request)
    assert unknown.status_code == response.status_code == 202
    assert unknown.json() == response.json()
    assert len(mails) == 1
    token = mails[0][1]
    with Session(test_db_engine) as db:
        assert db.get(User, test_user_session["user_id"]).reset_hash == hash_token(token)
    payload = {"token": token, "password": "Replacement password"}
    assert client.post("/api/auth/reset", json=payload).status_code == 204
    assert client.post("/api/auth/reset", json=payload).status_code == 400
    client.cookies.clear()
    client.cookies.set("dailyflow_session", test_user_session["token"])
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={**request, "password": payload["password"]}).status_code == 200


def test_expired_reset_rejected(authenticated_client, recovery_user, test_db_engine, test_user_session):
    with Session(test_db_engine) as db:
        user = db.get(User, test_user_session["user_id"])
        user.reset_hash = hash_token("expired")
        user.reset_expires = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    response = authenticated_client.post("/api/auth/reset", json={
        "token": "expired", "password": "Another test password",
    })
    assert response.status_code == 400
    assert authenticated_client.get("/api/auth/me").status_code == 200


def test_activation_resend_and_rate_limit(
    authenticated_client, recovery_user, monkeypatch, test_db_engine, test_user_session
):
    client = authenticated_client
    with Session(test_db_engine) as db:
        db.get(User, test_user_session["user_id"]).is_active = False
        db.commit()
    tokens = []
    monkeypatch.setattr(auth, "send_activation_email", lambda email, token, lang: tokens.append(token))
    for email in (recovery_user, recovery_user.upper(), recovery_user):
        assert client.post("/api/auth/recover", json={"email": email}).status_code == 202
    assert client.post("/api/auth/recover", json={"email": recovery_user}).status_code == 429
    assert len(tokens) == 3
    for token, status in zip(tokens, (200, 400, 400)):
        result = client.post("/api/auth/activate", json={"token": token, "password": "Activate this account"})
        assert result.status_code == status


def test_login_limit_shared_between_requests(authenticated_client):
    credentials = {"email": f"{uuid4()}@example.com", "password": "incorrect"}
    for i in range(11):
        response = authenticated_client.post("/api/auth/login", json=credentials)
        assert response.status_code == (401 if i < 10 else 429)
