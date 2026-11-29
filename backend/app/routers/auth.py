from fastapi import APIRouter

from app.deps import DB
from app.schemas.auth import LoginRequest, LoginResponse
from app.schemas.error import ErrorResponse
from app.services import auth

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="로그인",
    responses={401: {"model": ErrorResponse}},
)
def login(data: LoginRequest, db: DB) -> LoginResponse:
    return auth.login(db, data.login_id, data.password)


@router.post(
    "/guest",
    response_model=LoginResponse,
    summary="게스트 계정 만들기 (QR 공용 주소, 기본 꺼짐)",
    responses={403: {"model": ErrorResponse}, 503: {"model": ErrorResponse}},
)
def guest(db: DB) -> LoginResponse:
    return auth.create_guest(db)
