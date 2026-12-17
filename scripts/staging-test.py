"""Exercise the release with disposable Compose services and a local-only mailbox."""
import json
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener

origin = f"http://localhost:{int(os.getenv('STAGING_PORT', '3000'))}"
mailpit = f"http://localhost:{int(os.getenv('MAILPIT_PORT', '8025'))}/api/v1"
client = build_opener(HTTPCookieProcessor(CookieJar()))
email = f"staging-{secrets.token_hex(8)}@example.com"


def request(path, data=None, expected=200, method=None):
    req = Request(
        origin + "/api" + path, method=method,
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Origin": origin, "Content-Type": "application/json", "Accept-Language": "en-US"},
    )
    try:
        result = client.open(req, timeout=15)
    except HTTPError as exc:
        result = exc
    with result:
        if result.status != expected:
            raise RuntimeError(f"{path} returned {result.status}, expected {expected}")
        if expected not in (204, 401):
            return json.load(result)


def mail(pattern, timeout=15):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        with client.open(mailpit + "/messages", timeout=5) as response:
            messages = json.load(response)["messages"]
        for message in messages:
            if not any(recipient["Address"] == email for recipient in message["To"]):
                continue
            with client.open(mailpit + "/message/" + message["ID"], timeout=5) as response:
                match = re.search(pattern, json.load(response)["Text"])
            if match:
                return match[1]
        time.sleep(1)
    raise RuntimeError("Missing staging email in Mailpit")


def main():
    password = secrets.token_urlsafe(20)
    request("/auth/register", {"first_name": "Staging", "email": email}, 202)
    token = mail(r"/activate\?token=([\w-]+)")
    request("/auth/activate", {"token": token, "password": password})
    request("/auth/login", {"email": email, "password": password})
    now = datetime.now(timezone.utc)
    request("/tasks", {
        "title": "Staging reminder", "repeat": "weekly", "occurrences": 3,
        "time_zone": "Europe/Warsaw", "reminder_minutes": 15,
        "start": (now + timedelta(minutes=10)).isoformat(),
        "end": (now + timedelta(minutes=40)).isoformat(),
    }, 201)
    tasks = request("/tasks")
    if len(tasks) != 3 or len({task["series_id"] for task in tasks}) != 1 or not tasks[0]["series_id"]:
        raise RuntimeError("Unexpected series")
    mail(r"Upcoming task\s+(Staging reminder)", timeout=65)
    request("/tasks/" + tasks[1]["id"] + "?following=true", expected=204, method="DELETE")
    if len(request("/tasks")) != 1:
        raise RuntimeError("Series was not truncated")
    request("/auth/recover", {"email": email}, 202)
    new_password = secrets.token_urlsafe(20)
    request("/auth/reset", {"token": mail(r"/reset#token=([\w-]+)"), "password": new_password}, 204)
    request("/auth/me", expected=401)
    request("/auth/login", {"email": email, "password": new_password})
    request("/auth/me", {"password": new_password}, 204, "DELETE")
    print("Staging passed activation, login, recurrence, reminder delivery, recovery and deletion")


if __name__ == "__main__":
    main()
