
from uuid import UUID

from fastapi import Depends, HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models.user import User
from app.session_auth import get_current_user


def lock_admin_roles(db: Session) -> None:
    db.execute(text("SELECT pg_advisory_xact_lock(22012)"))


def has_other_active_admin(db: Session, user_id: UUID) -> bool:
    return db.scalar(
        select(User.id)
        .where(
            User.id != user_id,
            User.is_admin.is_(True),
            User.is_active.is_(True),
        )
        .limit(1)
    ) is not None


def get_current_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """
    Allow access only to authenticated administrators.
    """

    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )

    return current_user
