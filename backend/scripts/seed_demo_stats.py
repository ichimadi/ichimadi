"""발표용 더미 데이터: 「n명이 통했어요」 숫자가 비어 보이지 않게 가짜 계정과 도장을 넣는다.

더미 계정은 role 이 spare 라서 실제 통계에 섞인다. 발표가 끝나면 반드시 --remove 로 지운다.
로그인할 수 없는 계정이고(비밀번호 없음), 같은 시드로 다시 실행해도 중복되지 않는다.
"""

import argparse
import random
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.security import UNUSABLE_PASSWORD_HASH
from app.db import SessionLocal
from app.models import Phrase, PhraseSet, Stamp, StampProfile, User, UserRole

DUMMY_PREFIX = "dummy-"
MAX_COUNT = 999  # 아이디가 dummy-001 … dummy-999


def is_dummy(user: User) -> bool:
    """접두사만 같은 진짜 계정은 건드리지 않도록 비밀번호 없음·spare 까지 확인한다."""
    return (
        user.login_id.startswith(DUMMY_PREFIX)
        and user.role == UserRole.spare
        and user.password_hash == UNUSABLE_PASSWORD_HASH
    )


def _dummy_users(db: Session) -> list[User]:
    candidates = db.scalars(select(User).where(User.login_id.startswith(DUMMY_PREFIX)))
    return [user for user in candidates if is_dummy(user)]


def _phrase_ids(db: Session, set_code: str) -> list[str]:
    return list(
        db.scalars(
            select(Phrase.id)
            .join(PhraseSet, PhraseSet.code == Phrase.set_code)
            .where(Phrase.is_active, PhraseSet.is_active, Phrase.set_code == set_code)
            .order_by(Phrase.sort_order, Phrase.id)
        )
    )


def create_demo(db: Session, count: int, set_code: str, seed: int) -> tuple[int, int]:
    """더미 계정 count 개까지 채우고 도장을 넣는다. (새로 만든 계정 수, 새로 넣은 도장 수)"""
    phrase_ids = _phrase_ids(db, set_code)
    if not phrase_ids:
        raise ValueError(f"활성 한마디가 없습니다: {set_code} (먼저 scripts.seed 를 실행하세요)")
    now = datetime.now(UTC)
    created = added = 0
    for number in range(1, count + 1):
        login_id = f"{DUMMY_PREFIX}{number:03d}"
        user = db.scalar(select(User).where(User.login_id == login_id))
        if user is None:
            user = User(
                login_id=login_id, password_hash=UNUSABLE_PASSWORD_HASH, role=UserRole.spare
            )
            db.add(user)
            db.flush()
            created += 1
        elif not is_dummy(user):
            continue
        # 계정마다 같은 난수열을 쓰므로 다시 실행해도 같은 도장이 나온다(이미 있으면 건너뛴다).
        rng = random.Random(f"{seed}:{login_id}")
        engagement = rng.random()
        for index, phrase_id in enumerate(phrase_ids):
            roll = rng.random()
            minutes_ago = rng.randint(1, 240)
            # 앞쪽 한마디일수록 더 많이 통하고, 적극적인 계정일수록 도장이 많다.
            # engagement 가 낮은 일부 계정은 도장이 하나도 없다(참가자 > 도장 받은 사람)
            popularity = 0.85 - 0.5 * index / max(len(phrase_ids) - 1, 1)
            if engagement < 0.1 or roll >= popularity * (0.4 + 0.6 * engagement):
                continue
            # rowcount 는 INSERT 에서 믿을 수 없어서 RETURNING 으로 실제로 들어간 것만 센다
            inserted = db.scalar(
                insert(Stamp)
                .values(
                    user_id=user.id,
                    phrase_id=phrase_id,
                    stamped_at=now - timedelta(minutes=minutes_ago),
                )
                .on_conflict_do_nothing(index_elements=[Stamp.user_id, Stamp.phrase_id])
                .returning(Stamp.phrase_id)
            )
            added += inserted is not None
    db.flush()
    return created, added


def remove_demo(db: Session) -> int:
    """더미 계정과 그 도장·프로필을 지운다. 지운 계정 수를 돌려준다."""
    ids = [user.id for user in _dummy_users(db)]
    if ids:
        db.execute(delete(Stamp).where(Stamp.user_id.in_(ids)))
        db.execute(delete(StampProfile).where(StampProfile.user_id.in_(ids)))
        db.execute(delete(User).where(User.id.in_(ids)))
    db.flush()
    return len(ids)


def _confirmed() -> bool:
    try:
        return input("계속하려면 yes 입력: ").strip().lower() == "yes"
    except EOFError:  # 입력이 없는 곳(파이프, -T)에서는 취소로 본다
        print("입력이 없어 취소했습니다. 확인 없이 실행하려면 --yes 를 붙이세요")
        return False


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=30, help="더미 계정 수 (기본 30)")
    parser.add_argument("--set-code", default="hackathon", help="도장을 넣을 카테고리")
    parser.add_argument("--seed", type=int, default=2026, help="같은 값이면 같은 숫자")
    parser.add_argument("--remove", action="store_true", help="더미 계정과 도장을 모두 지운다")
    parser.add_argument("--yes", action="store_true", help="확인 없이 실행")
    args = parser.parse_args()
    if not args.remove and not 1 <= args.count <= MAX_COUNT:
        parser.error(f"--count 는 1~{MAX_COUNT} 이어야 합니다")
    with SessionLocal() as db:
        if args.remove:
            message = f"지울 더미 계정: {len(_dummy_users(db))}개 (도장·프로필 포함)"
        else:
            message = (
                f"더미 계정 {args.count}개까지 만들고 {args.set_code} 도장을 넣습니다. "
                "실제 통계에 섞입니다"
            )
        print(message)
        if not args.yes and not _confirmed():
            return
        if args.remove:
            print(f"removed {remove_demo(db)} dummy accounts")
        else:
            try:
                created, added = create_demo(db, args.count, args.set_code, args.seed)
            except ValueError as error:
                parser.error(str(error))
            print(f"created {created} accounts, added {added} stamps")
        db.commit()


if __name__ == "__main__":
    main()
