from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Phrase, PhraseSet, Stamp, User, UserRole
from app.schemas.stats import EventStats, PhraseStat, StatsResponse

# 통계에는 실제 참가자만 센다. 팀 테스트·시연(team, demo) 계정은 섞지 않는다.
COUNTED_ROLES = (UserRole.judge, UserRole.spare)


def get_stats(db: Session, set_code: str | None) -> StatsResponse:
    if set_code is not None:
        category = db.get(PhraseSet, set_code)
        if category is None or not category.is_active:
            raise AppError("unknown_phrase_set", "このカテゴリは見つかりませんでした", 404)
    # 활성 한마디만 (get_stamps 와 같은 기준)
    scope = [Phrase.is_active, PhraseSet.is_active]
    if set_code is not None:
        scope.append(Phrase.set_code == set_code)
    counted = User.role.in_(COUNTED_ROLES)

    # 한마디마다 도장을 받은 계정 수. 도장은 (계정, 한마디)당 하나라 행 수가 곧 사람 수다.
    # 아무도 못 받은 한마디도 0으로 나오게 outer join 한다.
    rows = db.execute(
        select(Phrase.id, Phrase.set_code, func.count(User.id).label("understood_count"))
        .join(PhraseSet, PhraseSet.code == Phrase.set_code)
        .outerjoin(Stamp, Stamp.phrase_id == Phrase.id)
        .outerjoin(User, (User.id == Stamp.user_id) & counted)
        .where(*scope)
        .group_by(Phrase.id, Phrase.set_code, PhraseSet.sort_order, Phrase.sort_order)
        .order_by(PhraseSet.sort_order, Phrase.set_code, Phrase.sort_order, Phrase.id)
    )
    phrases = [
        PhraseStat(phrase_id=row.id, set_code=row.set_code, understood_count=row.understood_count)
        for row in rows
    ]

    # 행사 전체. participants 는 도장이 없어도 센다. 나머지는 set_code 를 주면 그 카테고리만.
    participants = db.scalar(select(func.count()).select_from(User).where(counted))
    stamped_users, stamps = db.execute(
        select(func.count(func.distinct(Stamp.user_id)), func.count())
        .select_from(Stamp)
        .join(User, User.id == Stamp.user_id)
        .join(Phrase, Phrase.id == Stamp.phrase_id)
        .join(PhraseSet, PhraseSet.code == Phrase.set_code)
        .where(counted, *scope)
    ).one()
    return StatsResponse(
        event=EventStats(participants=participants, stamped_users=stamped_users, stamps=stamps),
        phrases=phrases,
    )
