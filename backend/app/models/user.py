from datetime import datetime
from enum import StrEnum

from sqlalchemy import BigInteger, DateTime, Enum, Identity, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class UserRole(StrEnum):
    judge = "judge"
    spare = "spare"
    team = "team"
    demo = "demo"


# POST /api/auth/guest 가 만드는 계정의 아이디 접두사 (ADR-007).
# 게스트를 알아보는 기준은 이것 하나다.
GUEST_PREFIX = "guest-"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    login_id: Mapped[str] = mapped_column(Text, unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[UserRole] = mapped_column(Enum(UserRole, name="user_role"))
    ja_name: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def is_guest(self) -> bool:
        return self.login_id.startswith(GUEST_PREFIX)
