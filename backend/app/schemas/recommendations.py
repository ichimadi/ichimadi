from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.llm.base import ReasonCode
from app.schemas.phrases import PhraseItem


class RecommendationRequest(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"examples": [{"hangul": 0, "korean": 1, "places": ["cafe", "transit"]}]}
    )
    # 진단 1번: ハングルは読めますか？ 0=読めない 1=少し 2=読める
    hangul: int = Field(ge=0, le=2)
    # 진단 2번: 韓国語はどのくらい知っていますか？
    # 0=ほとんど知らない 1=K-POP・ドラマで少し 2=簡単な会話ならできる
    korean: int = Field(ge=0, le=2)
    # 진단 3번: 今日行きたいところは？ 활성 카테고리 code 여러 개 (비어 있으면 장소 상관없이)
    places: list[str] = Field(default_factory=list, max_length=8)


class RecommendedItem(BaseModel):
    phrase: PhraseItem
    reason_code: ReasonCode


class RecommendationResponse(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "level": 1,
                    "items": [
                        {
                            "phrase": {
                                "id": "cafe4",
                                "set_code": "cafe",
                                "label": "店内で",
                                "ko": "마시고 갈게요",
                                "kana": "マシゴ カルケヨ",
                                "ja": "店内で飲んでいきます",
                                "when": "店内か持ち帰りか聞かれたとき",
                                "reply": "네, 머그컵에 드릴게요",
                                "reply_kana": "ネ、モグコベ ドゥリルケヨ",
                                "reply_ja": "はい、マグカップでお出しします",
                            },
                            "reason_code": "short_easy",
                        }
                    ],
                    "source": "llm",
                }
            ]
        }
    )
    # 진단 1·2번으로 서버가 규칙으로 정한다 (LLM 아님). 1=はじめて 2=すこし 3=会話にチャレンジ
    level: int = Field(ge=1, le=3)
    # 항상 3개. 이유 문구는 FE 가 reason_code 로 고정 문구를 고른다 (런타임 생성 텍스트 없음)
    items: list[RecommendedItem]
    # llm: Gemini 가 후보 중에서 고름(검증 통과), rule: LLM 을 못 써서 규칙으로 고름
    source: Literal["llm", "rule"]
