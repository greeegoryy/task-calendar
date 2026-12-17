import logging
import smtplib

from datetime import datetime, timedelta, timezone

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Cookie,
    Depends,
    HTTPException,
    Request,
    Response,
)
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.account_deletion import remove_account_data
from app.admin_auth import has_other_active_admin, lock_admin_roles
from app.config import COOKIE_SECURE
from app.database import get_db
from app.email_service import send_activation_email, send_reset_email
from app.limits import check_limit
from app.language import Language, request_language
from app.models.activation_token import ActivationToken
from app.models.audit_log import AuditLog
from app.models.user import User
from app.models.user_session import UserSession
from app.schemas.auth import (
    ActivateAccountInput,
    ActivateAccountResponse,
    DeleteAccountInput,
    LoginInput,
    LoginResponse,
    RecoveryInput,
    RegisterInput,
    RegisterResponse,
    UserOut,
)
from app.security import hash_password, verify_password
from app.session_auth import SESSION_COOKIE_NAME, get_current_user
from app.tokens import ACTIVATION_TTL, SESSION_TTL, generate_token, hash_token

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])

REGISTER_MESSAGE = (
    "If the email address is eligible, "
    "an activation link will be sent."
)

LOGIN_ERROR = "Invalid email or password."


def send_account_link(email: str, token: str, language: Language, reset: bool) -> None:
    try:
        send = send_reset_email if reset else send_activation_email
        send(email, token, language)
    except (smtplib.SMTPException, OSError):
        logger.error("Account email delivery failed.")


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=202,
)
def register(
    payload: RegisterInput,
    background: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    check_limit(db, "register", email, 5)
    first_name = payload.first_name.strip()

    if not first_name:
        return RegisterResponse(message=REGISTER_MESSAGE)

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user is not None:
        return RegisterResponse(message=REGISTER_MESSAGE)

    user = User(
        first_name=first_name,
        email=email,
        password_hash=None,
        is_active=False,
        is_admin=False,
    )

    token = generate_token()

    try:
        db.add(user)
        db.flush()

        activation_token = ActivationToken(
            user_id=user.id,
            token_hash=hash_token(token),
            expires_at=datetime.now(timezone.utc) + ACTIVATION_TTL,
        )

        db.add(activation_token)
        db.commit()

    except IntegrityError:
        db.rollback()
        return RegisterResponse(message=REGISTER_MESSAGE)

    background.add_task(send_account_link, email, token, request_language(request), False)
    return RegisterResponse(message=REGISTER_MESSAGE)


@router.post(
    "/activate",
    response_model=ActivateAccountResponse,
)
def activate_account(
    payload: ActivateAccountInput,
    db: Session = Depends(get_db),
):
    token_hash = hash_token(payload.token)

    activation_token = db.scalar(
        select(ActivationToken)
        .where(ActivationToken.token_hash == token_hash)
    )

    if activation_token is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired activation token.",
        )

    now = datetime.now(timezone.utc)

    if activation_token.expires_at <= now:
        db.delete(activation_token)
        db.commit()

        raise HTTPException(
            status_code=400,
            detail="Invalid or expired activation token.",
        )

    user = db.get(User, activation_token.user_id, with_for_update=True)

    if user is None or user.is_active or not db.get(ActivationToken, activation_token.id, with_for_update=True):
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired activation token.",
        )

    user.password_hash = hash_password(payload.password)
    user.is_active = True

    db.execute(delete(ActivationToken).where(ActivationToken.user_id == user.id))
    db.commit()

    return ActivateAccountResponse(
        message="Account activated successfully."
    )


@router.post(
    "/login",
    response_model=LoginResponse,
)
def login(
    payload: LoginInput,
    response: Response,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()

    check_limit(db, "login", email, 10)
    user = db.scalar(select(User).where(User.email == email).with_for_update())

    if (
        user is None
        or not user.is_active
        or user.password_hash is None
        or not verify_password(payload.password, user.password_hash)
    ):
        raise HTTPException(
            status_code=401,
            detail=LOGIN_ERROR,
        )

    session_token = generate_token()

    session = UserSession(
        user_id=user.id,
        token_hash=hash_token(session_token),
        expires_at=datetime.now(timezone.utc) + SESSION_TTL,
    )

    db.add(session)

    # Flush generates the session UUID before commit.
    db.flush()

    audit_log = AuditLog(
        user_id=user.id,
        action="LOGIN_SUCCESS",
        resource_type="session",
        resource_id=session.id,
        details={
            "result": "success",
        },
    )

    db.add(audit_log)

    # Session and audit event are saved atomically.
    db.commit()

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=int(SESSION_TTL.total_seconds()),
        path="/",
    )

    return LoginResponse(
        message="Logged in successfully."
    )


@router.get(
    "/me",
    response_model=UserOut,
)
def get_me(
    current_user: User = Depends(get_current_user),
):
    return current_user


@router.delete("/me", status_code=204)
def delete_account(
    payload: DeleteAccountInput,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    lock_admin_roles(db)
    user = db.scalar(
        select(User)
        .where(User.id == current_user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Not authenticated.")

    if user.password_hash is None or not verify_password(
        payload.password, user.password_hash
    ):
        raise HTTPException(status_code=403, detail="Incorrect password.")

    if user.is_admin and not has_other_active_admin(db, user.id):
        raise HTTPException(
            status_code=409, detail="Cannot remove the last active administrator."
        )

    remove_account_data(db, user)
    db.commit()
    clear_session_cookie(response)


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        secure=COOKIE_SECURE,
        httponly=True,
        samesite="lax",
    )


@router.post("/logout")
def logout(
    response: Response,
    dailyflow_session: str | None = Cookie(default=None),
    db: Session = Depends(get_db),
):
    if dailyflow_session:
        token_hash = hash_token(dailyflow_session)

        session = db.scalar(
            select(UserSession)
            .where(
                UserSession.token_hash == token_hash,
                UserSession.revoked_at.is_(None),
                UserSession.expires_at > datetime.now(timezone.utc),
            )
            .with_for_update()
        )

        if session is not None:
            session.revoked_at = datetime.now(timezone.utc)

            audit_log = AuditLog(
                user_id=session.user_id,
                action="LOGOUT",
                resource_type="session",
                resource_id=session.id,
                details={
                    "result": "success",
                },
            )

            db.add(audit_log)

            # Revocation and audit event are committed together.
            db.commit()

    clear_session_cookie(response)
    return {"message": "Logged out successfully."}


@router.post("/recover", status_code=202)
def recover(
    payload: RecoveryInput, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)
):
    """Send activation for pending accounts or a reset for active accounts."""
    email = str(payload.email).strip().lower()
    check_limit(db, "recover", email, 3)
    response = {"message": "If eligible, you will receive an email."}
    user = db.scalar(select(User).where(User.email == email).with_for_update())
    if not user:
        return response

    token = generate_token()
    now = datetime.now(timezone.utc)
    if user.is_active:
        user.reset_hash = hash_token(token)
        user.reset_expires = now + timedelta(minutes=30)
    else:
        db.execute(delete(ActivationToken).where(
            ActivationToken.user_id == user.id, ActivationToken.expires_at <= now
        ))
        db.add(ActivationToken(user_id=user.id, token_hash=hash_token(token),
                               expires_at=now + ACTIVATION_TTL))
    db.commit()

    background.add_task(send_account_link, email, token, request_language(request), user.is_active)
    return response


@router.post("/reset", status_code=204)
def reset_password(payload: ActivateAccountInput, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(
        User.reset_hash == hash_token(payload.token),
        User.is_active.is_(True),
    ).with_for_update())
    now = datetime.now(timezone.utc)
    if not user or not user.reset_expires or user.reset_expires <= now:
        raise HTTPException(400, "Invalid or expired reset token.")
    user.password_hash = hash_password(payload.password)
    user.reset_hash = user.reset_expires = None
    db.execute(update(UserSession).where(
        UserSession.user_id == user.id, UserSession.revoked_at.is_(None)
    ).values(revoked_at=now))
    db.add(AuditLog(user_id=user.id, action="PASSWORD_RESET", resource_type="user", resource_id=user.id))
    db.commit()
    clear_session_cookie(response)
