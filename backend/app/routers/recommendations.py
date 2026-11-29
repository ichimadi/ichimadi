from typing import Annotated

from fastapi import APIRouter, Depends

from app.deps import DB, CurrentUser, get_phrase_picker
from app.llm.base import PhrasePicker
from app.schemas.error import ErrorResponse
from app.schemas.recommendations import RecommendationRequest, RecommendationResponse
from app.services import recommendations

router = APIRouter(
    prefix="/recommendations", tags=["recommendations"], responses={401: {"model": ErrorResponse}}
)


@router.post(
    "",
    response_model=RecommendationResponse,
    summary="레벨 진단과 맞춤 한마디 3개 (P4)",
    description=(
        "진단 답(한글·한국어·장소)으로 레벨을 규칙으로 정하고, 검수된 활성 한마디 중 3개를 고른다. "
        "LLM 은 후보 id 와 이유 코드만 고르며, 실패하면 규칙으로 골라 항상 200 (source=rule)."
    ),
)
def recommend(
    data: RecommendationRequest,
    db: DB,
    user: CurrentUser,
    picker: Annotated[PhrasePicker, Depends(get_phrase_picker)],
) -> RecommendationResponse:
    return recommendations.recommend(db, picker, data)
