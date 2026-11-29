import pytest
from sqlalchemy import select

from app.models import Phrase, PhraseSet, Stamp


def stamp(db, user, *phrase_ids):
    for phrase_id in phrase_ids:
        db.add(Stamp(user_id=user.id, phrase_id=phrase_id))
    db.flush()


def get_stats(client, viewer, auth_header, query=""):
    return client.get(f"/api/stats{query}", headers=auth_header(viewer))


def add_cafe(db):
    """hackathon 뒤에 오는 카테고리 하나(한마디 c1 하나)."""
    db.add(PhraseSet(code="cafe", name_ja="カフェ", sort_order=1))
    db.flush()
    p = db.get(Phrase, "q1")
    values = {column.name: getattr(p, column.name) for column in Phrase.__table__.columns}
    values.update(id="c1", set_code="cafe", sort_order=0)
    db.add(Phrase(**values))
    db.flush()


def test_requires_auth(client):
    result = client.get("/api/stats")
    assert result.status_code == 401
    assert result.json()["code"] == "unauthorized"


def test_every_active_phrase_is_listed_even_with_no_stamps(
    client, db, seeded, make_user, auth_header
):
    viewer = make_user()
    body = get_stats(client, viewer, auth_header).json()
    expected = list(db.scalars(select(Phrase.id).order_by(Phrase.sort_order)))
    assert [p["phrase_id"] for p in body["phrases"]] == expected
    assert all(p["set_code"] == "hackathon" and p["understood_count"] == 0 for p in body["phrases"])
    assert body["event"] == {"participants": 1, "stamped_users": 0, "stamps": 0}


def test_counts_people_and_a_repeat_counts_once(client, db, seeded, make_user, auth_header):
    a, b, c = make_user("a"), make_user("b", role="spare"), make_user("c")
    stamp(db, a, "q1", "q2")
    stamp(db, b, "q1")
    # 같은 사람이 같은 한마디를 API 로 두 번 더 보내도 한 명이다
    for _ in range(2):
        client.post("/api/me/stamps", headers=auth_header(a), json={"phrase_id": "q1"})
    body = get_stats(client, c, auth_header).json()
    counts = {p["phrase_id"]: p["understood_count"] for p in body["phrases"]}
    assert (counts["q1"], counts["q2"], counts["q3"]) == (2, 1, 0)
    assert body["event"] == {"participants": 3, "stamped_users": 2, "stamps": 3}


def test_team_and_demo_accounts_are_not_counted(client, db, seeded, make_user, auth_header):
    judge = make_user("judge01")
    team, demo = make_user("team01", role="team"), make_user("demo01", role="demo")
    for user in (judge, team, demo):
        stamp(db, user, "q1")
    # 팀 계정이 불러도 통계에는 섞이지 않는다
    body = get_stats(client, team, auth_header).json()
    assert body["phrases"][0] == {"phrase_id": "q1", "set_code": "hackathon", "understood_count": 1}
    assert body["event"] == {"participants": 1, "stamped_users": 1, "stamps": 1}


@pytest.mark.parametrize("kind", ["phrase", "set"])
def test_inactive_content_is_left_out(client, db, seeded, make_user, auth_header, kind):
    user = make_user()
    stamp(db, user, "q1", "q2")
    if kind == "phrase":
        db.get(Phrase, "q1").is_active = False
    else:
        db.get(PhraseSet, "hackathon").is_active = False
    db.flush()
    body = get_stats(client, user, auth_header).json()
    if kind == "phrase":
        assert "q1" not in [p["phrase_id"] for p in body["phrases"]]
        assert body["event"] == {"participants": 1, "stamped_users": 1, "stamps": 1}
    else:
        assert body["phrases"] == []
        assert body["event"] == {"participants": 1, "stamped_users": 0, "stamps": 0}


def test_categories_in_order_and_filter(client, db, seeded, make_user, auth_header):
    add_cafe(db)
    a, b = make_user("a"), make_user("b")
    stamp(db, a, "q1", "c1")
    stamp(db, b, "c1")
    everything = get_stats(client, a, auth_header).json()
    assert [p["set_code"] for p in everything["phrases"]][-2:] == ["hackathon", "cafe"]
    assert everything["phrases"][-1] == {
        "phrase_id": "c1",
        "set_code": "cafe",
        "understood_count": 2,
    }
    assert everything["event"] == {"participants": 2, "stamped_users": 2, "stamps": 3}
    # set_code 를 주면 그 카테고리만. participants 는 그대로 전체 참가자
    only = get_stats(client, a, auth_header, "?set_code=cafe").json()
    assert only["phrases"] == [{"phrase_id": "c1", "set_code": "cafe", "understood_count": 2}]
    assert only["event"] == {"participants": 2, "stamped_users": 2, "stamps": 2}
    hackathon = get_stats(client, a, auth_header, "?set_code=hackathon").json()
    assert hackathon["event"] == {"participants": 2, "stamped_users": 1, "stamps": 1}


@pytest.mark.parametrize("kind", ["missing", "inactive"])
def test_unknown_phrase_set(client, db, seeded, make_user, auth_header, kind):
    if kind == "inactive":
        db.get(PhraseSet, "hackathon").is_active = False
        db.flush()
    result = get_stats(
        client,
        make_user(),
        auth_header,
        "?set_code=" + ("nope" if kind == "missing" else "hackathon"),
    )
    assert result.status_code == 404
    assert result.json() == {
        "code": "unknown_phrase_set",
        "message_ja": "このカテゴリは見つかりませんでした",
    }
