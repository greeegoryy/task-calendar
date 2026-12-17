import os


ALLOWED_ORIGINS = {
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000",
    ).split(",")
    if origin.strip()
}

COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() != "false"
