import secrets

from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.normalize import normalize_login_id, normalize_password
from app.core.security import (
    DUMMY_HASH,
    UNUSABLE_PASSWORD_HASH,
    create_access_token,
    verify_password,
)
from app.models import User, UserRole
from app.models.user import GUEST_PREFIX
from app.schemas.auth import LoginResponse

# 무작위 아이디가 겹치면(48비트라 사실상 없다) 이만큼만 다시 뽑는다
GUEST_ID_ATTEMPTS = 3
# 게스트 만들기를 한 번에 하나씩 하게 하는 advisory lock 번호 (상한 확인과 INSERT 사이를 지킨다)
GUEST_LOCK_KEY = 7007


def _login_response(user: User) -> LoginResponse:
    return LoginResponse(
        access_token=create_access_token(user.id),
        account_id=user.login_id,
        expires_in=settings.jwt_expire_hours * 3600,
    )


def login(db: Session, login_id: str, password: str) -> LoginResponse:
    user = db.scalar(select(User).where(User.login_id == normalize_login_id(login_id)))
    valid = verify_password(
        normalize_password(password), user.password_hash if user else DUMMY_HASH
    )
    if user is None or not valid:
        raise AppError("invalid_credentials", "IDかパスワードが違います", 401)
    return _login_response(user)


def create_guest(db: Session) -> LoginResponse:
    """QR 공용 주소로 들어온 사람마다 계정을 하나 만든다(ADR-007). 비밀번호는 없다: 토큰만 쓴다."""
    if not settings.guest_accounts_enabled:
        raise AppError("guest_disabled", "ゲストでは始められません", 403)
    # 동시에 들어와도 상한을 넘지 않게 커밋까지 한 명씩 만든다 (몇 밀리초라 느려지지 않는다)
    db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": GUEST_LOCK_KEY})
    guests = db.scalar(
        select(func.count()).select_from(User).where(User.login_id.startswith(GUEST_PREFIX))
    )
    if guests >= settings.guest_max_accounts:
        raise AppError("guest_limit_reached", "ゲストの人数が上限に達しました", 503)
    for _ in range(GUEST_ID_ATTEMPTS):
        user = User(
            login_id=GUEST_PREFIX + secrets.token_hex(6),
            password_hash=UNUSABLE_PASSWORD_HASH,
            role=UserRole.spare,
        )
        try:
            with db.begin_nested():
                db.add(user)
        except IntegrityError:
            continue
        db.commit()
        return _login_response(user)
    raise AppError("guest_unavailable", "ゲストを作れませんでした。もう一度お試しください", 503)
