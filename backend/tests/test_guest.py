from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app.core.config import Settings, settings
from app.core.security import UNUSABLE_PASSWORD_HASH, decode_access_token, verify_password
from app.deps import get_name_generator
from app.llm.base import Candidate
from app.main import app
from app.models import User, UserRole
from app.services import llm_budget


@pytest.fixture
def guests_on(monkeypatch):
    monkeypatch.setattr(settings, "guest_accounts_enabled", True)
    # 개발자의 backend/.env 에 GUEST_MAX_ACCOUNTS 가 있어도 이 테스트들은 같은 상한으로 돈다
    monkeypatch.setattr(settings, "guest_max_accounts", 500)


@pytest.fixture(autouse=True)
def fresh_llm_budget():
    llm_budget.reset()
    yield
    llm_budget.reset()


def guest_count(db) -> int:
    return db.scalar(
        select(func.count()).select_from(User).where(User.login_id.startswith("guest-"))
    )


def fixed_ids(monkeypatch, *tokens):
    """무작위 아이디를 정해 둔 순서로 뽑게 한다 (다 쓰면 마지막 값을 계속 쓴다)."""
    queue = list(tokens)
    monkeypatch.setattr(
        "app.services.auth.secrets",
        SimpleNamespace(token_hex=lambda _n: queue.pop(0) if len(queue) > 1 else queue[0]),
    )


def test_settings_default_to_off_with_a_cap():
    assert Settings.model_fields["guest_accounts_enabled"].default is False
    assert Settings.model_fields["guest_max_accounts"].default == 500


def test_guest_is_off_when_the_flag_is_off(client, db, monkeypatch):
    monkeypatch.setattr(settings, "guest_accounts_enabled", False)
    result = client.post("/api/auth/guest")
    assert result.status_code == 403
    assert result.json() == {"code": "guest_disabled", "message_ja": "ゲストでは始められません"}
    assert guest_count(db) == 0


def test_guest_gets_a_working_account(client, db, guests_on):
    result = client.post("/api/auth/guest")
    assert result.status_code == 200
    body = result.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == settings.jwt_expire_hours * 3600
    assert body["account_id"].startswith("guest-")
    user = db.scalar(select(User).where(User.login_id == body["account_id"]))
    assert user.role == UserRole.spare
    assert decode_access_token(body["access_token"]) == user.id
    me = client.get("/api/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["account_id"] == body["account_id"]
    assert me.json()["animal"] is None and me.json()["korean_name"] is None


def test_every_call_makes_a_new_account(client, db, guests_on):
    first = client.post("/api/auth/guest").json()
    second = client.post("/api/auth/guest").json()
    assert first["account_id"] != second["account_id"]
    assert guest_count(db) == 2


def test_guest_cannot_log_in_with_a_password(client, db, guests_on):
    account = client.post("/api/auth/guest").json()["account_id"]
    assert db.scalar(select(User.password_hash).where(User.login_id == account)) == (
        UNUSABLE_PASSWORD_HASH
    )
    assert verify_password("4821", UNUSABLE_PASSWORD_HASH) is False
    for password in ("4821", "!", UNUSABLE_PASSWORD_HASH):
        result = client.post("/api/auth/login", json={"login_id": account, "password": password})
        assert result.status_code == 401
        assert result.json()["code"] == "invalid_credentials"


def test_limit_counts_only_guest_accounts(client, db, make_user, monkeypatch, guests_on):
    monkeypatch.setattr(settings, "guest_max_accounts", 2)
    for number in range(5):
        make_user(f"j{number:02d}")  # 일반 계정은 상한에 세지 않는다
    assert client.post("/api/auth/guest").status_code == 200
    assert client.post("/api/auth/guest").status_code == 200
    result = client.post("/api/auth/guest")
    assert result.status_code == 503
    assert result.json()["code"] == "guest_limit_reached"
    assert guest_count(db) == 2


def test_zero_limit_means_no_new_guests(client, db, monkeypatch, guests_on):
    monkeypatch.setattr(settings, "guest_max_accounts", 0)
    result = client.post("/api/auth/guest")
    assert result.status_code == 503
    assert result.json()["code"] == "guest_limit_reached"
    assert guest_count(db) == 0
    assert Settings(guest_max_accounts=0).guest_max_accounts == 0


def test_cap_is_checked_under_the_advisory_lock(client, db, monkeypatch, guests_on):
    """상한 확인과 INSERT 사이에 다른 요청이 끼어들지 못하게, 세기 전에 lock 을 잡는다."""
    events = []
    real_execute, real_scalar = db.execute, db.scalar

    def execute(statement, *args, **kwargs):
        events.append("lock" if "pg_advisory_xact_lock" in str(statement) else "execute")
        return real_execute(statement, *args, **kwargs)

    def scalar(statement, *args, **kwargs):
        events.append("count")
        return real_scalar(statement, *args, **kwargs)

    monkeypatch.setattr(db, "execute", execute)
    monkeypatch.setattr(db, "scalar", scalar)
    assert client.post("/api/auth/guest").status_code == 200
    assert "lock" in events and events.index("lock") < events.index("count")


def test_retries_when_the_random_id_collides(client, make_user, monkeypatch, guests_on):
    make_user("guest-aaaaaaaaaaaa")
    fixed_ids(monkeypatch, "aaaaaaaaaaaa", "bbbbbbbbbbbb")
    result = client.post("/api/auth/guest")
    assert result.status_code == 200
    assert result.json()["account_id"] == "guest-bbbbbbbbbbbb"


def test_gives_up_after_repeated_collisions(client, db, make_user, monkeypatch, guests_on):
    make_user("guest-aaaaaaaaaaaa")
    fixed_ids(monkeypatch, "aaaaaaaaaaaa")
    result = client.post("/api/auth/guest")
    assert result.status_code == 503
    assert result.json()["code"] == "guest_unavailable"
    assert guest_count(db) == 1


class CountingGenerator:
    model = "fake-flash"

    def __init__(self):
        self.calls = []

    def generate(self, full_name):
        self.calls.append(full_name)
        return [Candidate(name=name, note="読み") for name in ("전양자", "전요코", "전서연")]


def suggest(client, headers, name):
    return client.post("/api/names/suggest", headers=headers, json={"ja_name": name})


def test_guest_name_suggestions_are_capped_but_cache_hits_are_free(
    client, make_user, auth_header, monkeypatch, guests_on
):
    """게스트 토큰으로 유료 LLM 을 끝없이 부르지 못하게 한다. 카드로 발급한 계정은 그대로다."""
    generator = CountingGenerator()
    app.dependency_overrides[get_name_generator] = lambda: generator
    monkeypatch.setattr(llm_budget, "GUEST_LLM_CALLS", 3)
    token = client.post("/api/auth/guest").json()["access_token"]
    guest = {"Authorization": f"Bearer {token}"}
    assert [suggest(client, guest, f"田中{n}").status_code for n in range(1, 4)] == [200] * 3
    over = suggest(client, guest, "田中4")
    assert over.status_code == 503
    assert over.json()["code"] == "name_suggest_unavailable"
    assert len(generator.calls) == 3  # 넘은 요청은 LLM 을 부르지 않았다
    assert suggest(client, guest, "田中1").status_code == 200  # 이미 있는 이름은 캐시라 공짜
    issued = auth_header(make_user("j01"))
    assert [suggest(client, issued, f"鈴木{n}").status_code for n in range(1, 8)] == [200] * 7


def test_guest_stamps_are_counted_in_stats(client, seeded, make_user, auth_header, guests_on):
    token = client.post("/api/auth/guest").json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert (
        client.post("/api/me/stamps", headers=headers, json={"phrase_id": "q1"}).status_code == 200
    )
    body = client.get("/api/stats", headers=headers).json()
    assert body["phrases"][0] == {"phrase_id": "q1", "set_code": "hackathon", "understood_count": 1}
    assert body["event"] == {"participants": 1, "stamped_users": 1, "stamps": 1}
