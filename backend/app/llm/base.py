from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict


class Candidate(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"examples": [{"name": "전양자", "note": "「田」と「陽子」の韓国語読み"}]}
    )
    name: str
    note: str


class NameGeneratorError(Exception):
    pass


class NameGenerator(Protocol):
    model: str

    def generate(self, full_name: str) -> list[Candidate]: ...


# P4 맞춤 한마디 추천. LLM 은 검수된 한마디 후보 중에서 id 와 이유 코드만 고른다
# (문장 생성 없음, ADR-006)
ReasonCode = Literal["short_easy", "place_match", "reply_simple", "next_step"]
REASON_CODES: tuple[str, ...] = ("short_easy", "place_match", "reply_simple", "next_step")


class PhraseCandidate(BaseModel):
    """LLM 에 보내는 후보 하나. 한마디 원문 중 고르는 데 필요한 칸만 담는다."""

    id: str
    set: str
    ko: str
    ja: str
    chars: int
    reply_chars: int


class Pick(BaseModel):
    phrase_id: str
    reason_code: ReasonCode


class PhrasePickerError(Exception):
    pass


class PhrasePicker(Protocol):
    model: str

    def pick(
        self, level: int, places: list[str], candidates: list[PhraseCandidate]
    ) -> list[Pick]: ...
