import hashlib
import secrets
from datetime import timedelta

ACTIVATION_TTL = timedelta(hours=24)
SESSION_TTL = timedelta(days=7)


def generate_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Only store the digest of a random activation or session token."""
    return hashlib.sha256(token.encode()).hexdigest()
