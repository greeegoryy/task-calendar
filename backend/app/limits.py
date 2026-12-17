from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.user import AuthLimit
from app.tokens import hash_token


def check_limit(db: Session, action: str, email: str, maximum: int) -> None:
    """A fixed 15-minute window shared by every API replica, including failed requests."""
    now = datetime.now(timezone.utc)
    key = hash_token(f"{action}:{email}")
    db.execute(delete(AuthLimit).where(AuthLimit.expires <= now))
    count = db.scalar(
        insert(AuthLimit).values(key=key, expires=now + timedelta(minutes=15), attempts=1)
        .on_conflict_do_update(index_elements=[AuthLimit.key], set_={"attempts": AuthLimit.attempts + 1})
        .returning(AuthLimit.attempts)
    )
    db.commit()
    if count > maximum:
        raise HTTPException(429, "Too many attempts. Try again later.")
