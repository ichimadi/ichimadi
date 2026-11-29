"""P4 레벨 진단·맞춤 한마디 (ADR-006).

- 레벨은 진단 1·2번 답으로 규칙이 정한다. LLM 은 쓰지 않는다.
- 추천은 LLM(Gemini)이 검수된 한마디 후보 중에서 id 3개와 이유 코드만 고른다. 문장은 만들지 않는다.
- LLM 이 실패하거나(키 없음·시간 초과·이상한 출력) 검증에 걸리면 규칙으로 고른다.
  응답은 항상 200 이다.
- LLM 결과는 (레벨, 장소) 조합별로 프로세스 메모리에 캐시한다. 조합은 3 × 2^장소 수로 작다.
"""

import re
import statistics
import threading
from collections.abc import Iterable

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.llm.base import (
    REASON_CODES,
    PhraseCandidate,
    PhrasePicker,
    PhrasePickerError,
    Pick,
    ReasonCode,
)
from app.schemas.phrases import PhraseItem
from app.schemas.recommendations import (
    RecommendationRequest,
    RecommendationResponse,
    RecommendedItem,
)
from app.services import phrases as phrase_service

PICK_COUNT = 3
HANGUL = re.compile(r"[가-힣]")

CacheKey = tuple[int, tuple[str, ...]]
_cache: dict[CacheKey, list[Pick]] = {}
_cache_lock = threading.Lock()


def clear_cache() -> None:
    with _cache_lock:
        _cache.clear()


def level_of(hangul: int, korean: int) -> int:
    """진단 1(한글)·2(한국어를 아는 정도) 답의 합으로 정한다. 0~1 → 1, 2 → 2, 3~4 → 3."""
    score = hangul + korean
    return 1 if score <= 1 else 2 if score == 2 else 3


def chars(text: str) -> int:
    """한글 글자 수. 공백·기호는 세지 않는다."""
    return len(HANGUL.findall(text))


def is_ask(phrase: PhraseItem) -> bool:
    """부탁(…주세요)이나 질문(…?). 가리키며 말할 수 있고 상대가 행동·짧은 대답으로 반응한다."""
    ko = phrase.ko.strip()
    return ko.endswith("?") or ko.endswith("주세요")


def candidates_for(pool: list[PhraseItem], places: list[str]) -> list[PhraseCandidate]:
    """LLM 에 보내는 후보. 선택한 장소의 한마디를 앞에 둔다."""
    ordered = [p for p in pool if p.set_code in places] + [
        p for p in pool if p.set_code not in places
    ]
    return [
        PhraseCandidate(
            id=p.id, set=p.set_code, ko=p.ko, ja=p.ja, chars=chars(p.ko), reply_chars=chars(p.reply)
        )
        for p in ordered
    ]


def rule_key(level: int, median: float):
    def key(indexed: tuple[int, PhraseItem]):
        order, p = indexed
        n, reply = chars(p.ko), chars(p.reply)
        if level == 1:
            # 한글을 못 읽고 한국어도 거의 모르는 여행자:
            # 부탁·질문형을 먼저, 그 안에서 짧고 대답도 짧은 순
            return (0 if is_ask(p) else 1, 2 * n + reply, order)
        if level == 3:
            # 긴 문장, 대답을 듣고 이어 갈 수 있는 질문을 먼저
            return (-(n + (2 if p.ko.strip().endswith("?") else 0)), order)
        return (abs(n - median), reply, order)

    return key


def rule_reason(level: int, phrase: PhraseItem, places: list[str]) -> ReasonCode:
    if level == 1:
        return "reply_simple" if chars(phrase.reply) <= 6 else "short_easy"
    if level == 3:
        return "next_step"
    return "place_match" if phrase.set_code in places else "short_easy"


def rule_picks(level: int, places: list[str], pool: list[PhraseItem]) -> list[Pick]:
    """규칙 기반 추천. 선택한 장소들에서 번갈아 고르고, 모자라면 나머지에서 채운다."""
    median = statistics.median(chars(p.ko) for p in pool) if pool else 0
    key = rule_key(level, median)
    ranked = [p for _, p in sorted(enumerate(pool), key=key)]
    picked: list[PhraseItem] = []
    queues = [[p for p in ranked if p.set_code == place] for place in places]
    while len(picked) < PICK_COUNT and any(queues):
        for queue in queues:
            if queue and len(picked) < PICK_COUNT:
                picked.append(queue.pop(0))
    for p in ranked:
        if len(picked) >= PICK_COUNT:
            break
        if p not in picked:
            picked.append(p)
    return [Pick(phrase_id=p.id, reason_code=rule_reason(level, p, places)) for p in picked]


def valid_picks(picks: Iterable[object], pool_ids: set[str]) -> list[Pick] | None:
    """LLM 출력 검증: 정확히 3개, 모두 후보 안의 id, 중복 없음, 이유 코드는 정해진 값."""
    try:
        checked = [Pick.model_validate(p) for p in picks]
    except (ValidationError, TypeError):
        return None
    ids = [p.phrase_id for p in checked]
    if (
        len(checked) != PICK_COUNT
        or len(set(ids)) != PICK_COUNT
        or any(i not in pool_ids for i in ids)
        or any(p.reason_code not in REASON_CODES for p in checked)
    ):
        return None
    return checked


def normalize_places(raw: list[str], pool: list[PhraseItem]) -> list[str]:
    """중복을 빼고 카테고리 순서로 맞춘다. 활성 한마디가 없는 code 는 422."""
    order = list(dict.fromkeys(p.set_code for p in pool))
    wanted = {place.strip() for place in raw}
    if not wanted <= set(order):
        raise AppError("invalid_places", "行きたいところを選び直してください", 422)
    return [code for code in order if code in wanted]


def recommend(
    db: Session, picker: PhrasePicker, data: RecommendationRequest
) -> RecommendationResponse:
    level = level_of(data.hangul, data.korean)
    pool = phrase_service.get_phrases(db, None).phrases
    places = normalize_places(data.places, pool)
    by_id = {p.id: p for p in pool}
    key: CacheKey = (level, tuple(places))

    with _cache_lock:
        cached = _cache.get(key)
    picks = valid_picks(cached, set(by_id)) if cached is not None else None
    source = "llm"
    if picks is None:
        # LLM 호출(최대 10초) 동안 DB 연결을 붙잡지 않도록
        # 읽기 트랜잭션을 끝내고 연결을 풀에 돌려준다.
        db.commit()
        try:
            picks = valid_picks(
                picker.pick(level, places, candidates_for(pool, places)), set(by_id)
            )
        except (PhrasePickerError, ValidationError, TypeError, AttributeError, ValueError):
            picks = None
        if picks is None:
            picks, source = rule_picks(level, places, pool), "rule"
        else:
            with _cache_lock:
                picks = _cache.setdefault(key, picks)

    return RecommendationResponse(
        level=level,
        items=[
            RecommendedItem(phrase=by_id[p.phrase_id], reason_code=p.reason_code) for p in picks
        ],
        source=source,
    )
