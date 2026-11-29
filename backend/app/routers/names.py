from typing import Annotated

from fastapi import APIRouter, Depends

from app.deps import DB, CurrentUser, get_name_generator
from app.llm.base import NameGenerator
from app.schemas.error import ErrorResponse
from app.schemas.names import NameSuggestRequest, NameSuggestResponse
from app.services import llm_budget, names

router = APIRouter(prefix="/names", tags=["names"], responses={401: {"model": ErrorResponse}})


@router.post(
    "/suggest",
    response_model=NameSuggestResponse,
    summary="한국식 이름 후보",
    responses={503: {"model": ErrorResponse}},
)
def suggest(
    data: NameSuggestRequest,
    db: DB,
    user: CurrentUser,
    generator: Annotated[NameGenerator, Depends(get_name_generator)],
) -> NameSuggestResponse:
    # 게스트 계정은 LLM 호출 횟수에 상한이 있다(ADR-007). 카드로 발급한 계정은 그대로다.
    spend = (lambda: llm_budget.spend(user.id)) if user.is_guest else None
    return NameSuggestResponse(candidates=names.suggest(db, generator, data.ja_name, spend))
