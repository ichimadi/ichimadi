from fastapi import APIRouter

from app.deps import DB, CurrentUser
from app.schemas.error import ErrorResponse
from app.schemas.stats import StatsResponse
from app.services import stats

router = APIRouter(prefix="/stats", tags=["stats"], responses={401: {"model": ErrorResponse}})


@router.get(
    "",
    response_model=StatsResponse,
    summary="「n명이 통했어요」 통계 (한마디별·행사 전체)",
    responses={404: {"model": ErrorResponse}},
)
def get_stats(db: DB, _user: CurrentUser, set_code: str | None = None) -> StatsResponse:
    return stats.get_stats(db, set_code)
