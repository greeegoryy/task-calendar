from sqlalchemy import and_, delete, or_
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.user import User


def remove_account_data(db: Session, user: User) -> None:
    user_id, email = user.id, user.email
    db.execute(delete(AuditLog).where(AuditLog.user_id == user_id))

    # Foreign keys remove tasks, sessions and activation tokens.
    db.delete(user)
    db.flush()

    # Admin events can contain the deleted user's details even if someone else acted.
    db.execute(
        delete(AuditLog).where(
            or_(
                and_(AuditLog.resource_type == "user", AuditLog.resource_id == user_id),
                AuditLog.details["task_owner_id"].as_string() == str(user_id),
                AuditLog.details["task_owner_email"].as_string() == email,
                AuditLog.details["target_email"].as_string() == email,
            )
        )
    )
