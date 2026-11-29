from contextlib import ExitStack, nullcontext
from unittest.mock import patch

import pytest
from sqlalchemy import func, select

from app.core.security import UNUSABLE_PASSWORD_HASH
from app.models import Stamp, StampProfile, User, UserRole
from scripts.seed_demo_stats import DUMMY_PREFIX, create_demo, main, remove_demo


def dummy_users(db):
    return db.scalars(select(User).where(User.login_id.startswith(DUMMY_PREFIX))).all()


def stamp_pairs(db):
    return set(
        db.execute(select(User.login_id, Stamp.phrase_id).join(Stamp, Stamp.user_id == User.id))
    )


def run(db, *arguments, answer=None):
    """CLI 를 같은 DB 세션으로 실행한다. answer 는 확인 질문에 대한 입력."""
    with ExitStack() as stack:
        stack.enter_context(
            patch("scripts.seed_demo_stats.SessionLocal", return_value=nullcontext(db))
        )
        stack.enter_context(patch("sys.argv", ["seed_demo_stats", *arguments]))
        if answer is not None:
            stack.enter_context(patch("builtins.input", return_value=answer))
        main()


def test_creates_accounts_nobody_can_log_in_to(db, seeded):
    created, added = create_demo(db, 10, "hackathon", 1)
    users = dummy_users(db)
    assert created == len(users) == 10
    assert all(
        u.role == UserRole.spare and u.password_hash == UNUSABLE_PASSWORD_HASH for u in users
    )
    assert added == len(stamp_pairs(db)) > 0


def test_rerun_adds_nothing(db, seeded):
    created, added = create_demo(db, 10, "hackathon", 1)
    assert create_demo(db, 10, "hackathon", 1) == (0, 0)
    assert len(dummy_users(db)) == 10
    assert len(stamp_pairs(db)) == added
    assert created == 10


def test_same_seed_gives_the_same_stamps(db, seeded):
    create_demo(db, 8, "hackathon", 7)
    first = stamp_pairs(db)
    remove_demo(db)
    create_demo(db, 8, "hackathon", 7)
    assert stamp_pairs(db) == first


def test_some_accounts_have_no_stamps_so_participants_exceed_stamped(db, seeded):
    create_demo(db, 40, "hackathon", 1)
    with_stamps = db.scalar(select(func.count(func.distinct(Stamp.user_id))))
    assert 0 < with_stamps < 40


def test_a_real_account_with_the_same_id_is_left_alone(db, seeded, make_user):
    real = make_user("dummy-002", role="spare")
    created, _ = create_demo(db, 3, "hackathon", 1)
    assert created == 2
    assert db.get(User, real.id).password_hash != UNUSABLE_PASSWORD_HASH
    assert db.scalar(select(func.count()).select_from(Stamp).where(Stamp.user_id == real.id)) == 0


def test_remove_only_touches_dummy_accounts(db, seeded, make_user):
    create_demo(db, 5, "hackathon", 1)
    judge = make_user("judge01")
    lookalike = make_user("dummy-900", role="spare")  # 접두사만 같은 진짜 계정
    db.add_all(
        [Stamp(user_id=judge.id, phrase_id="q1"), Stamp(user_id=lookalike.id, phrase_id="q1")]
    )
    db.add(StampProfile(user_id=lookalike.id, animal="bear"))
    db.flush()
    assert remove_demo(db) == 5
    db.expire_all()
    assert [u.login_id for u in dummy_users(db)] == ["dummy-900"]
    assert db.get(User, judge.id) is not None
    assert {pair[0] for pair in stamp_pairs(db)} == {"judge01", "dummy-900"}
    assert db.get(StampProfile, lookalike.id) is not None


def test_dummy_data_shows_up_in_stats(client, db, seeded, make_user, auth_header):
    create_demo(db, 20, "hackathon", 1)
    body = client.get("/api/stats", headers=auth_header(make_user())).json()
    assert body["event"]["participants"] == 21
    assert 0 < body["event"]["stamped_users"] < 21
    assert sum(p["understood_count"] for p in body["phrases"]) == body["event"]["stamps"]


def test_cli_asks_before_creating(db, seeded):
    run(db, "--count", "5", answer="no")
    assert dummy_users(db) == []
    run(db, "--count", "5", answer="yes")
    assert len(dummy_users(db)) == 5


def test_cli_create_and_remove_with_yes(db, seeded):
    run(db, "--count", "5", "--yes")
    assert len(dummy_users(db)) == 5
    run(db, "--remove", answer="no")
    assert len(dummy_users(db)) == 5
    run(db, "--remove", "--yes")
    assert dummy_users(db) == []
    assert stamp_pairs(db) == set()


def test_cli_without_input_cancels_instead_of_crashing(db, seeded):
    with ExitStack() as stack:
        stack.enter_context(
            patch("scripts.seed_demo_stats.SessionLocal", return_value=nullcontext(db))
        )
        stack.enter_context(patch("sys.argv", ["seed_demo_stats", "--count", "5"]))
        stack.enter_context(patch("builtins.input", side_effect=EOFError))
        main()
    assert dummy_users(db) == []


def test_cli_remove_ignores_count(db, seeded):
    run(db, "--count", "5", "--yes")
    run(db, "--remove", "--count", "0", "--yes")
    assert dummy_users(db) == []


def test_cli_without_phrases_creates_nothing(db):
    with pytest.raises(SystemExit) as exc:
        run(db, "--count", "3", "--yes")
    assert exc.value.code == 2
    assert dummy_users(db) == []


@pytest.mark.parametrize("count", ["0", "1000", "-1"])
def test_cli_rejects_a_bad_count(db, seeded, count):
    with pytest.raises(SystemExit) as exc:
        run(db, "--count", count, "--yes")
    assert exc.value.code == 2
    assert dummy_users(db) == []
