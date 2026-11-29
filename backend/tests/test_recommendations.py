import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from google.genai import _api_client, _transformers, types

from app.core.config import Settings
from app.deps import get_phrase_picker
from app.llm.base import PhrasePickerError, Pick
from app.llm.gemini import GeminiPhrasePicker, pick_response_schema
from app.main import app
from app.services import recommendations
from app.services.recommendations import chars, level_of
from scripts.seed import seed
from tests.conftest import CONTENT

URL = "/api/recommendations"
LLM_PICKS = [
    Pick(phrase_id="cafe2", reason_code="next_step"),
    Pick(phrase_id="transit1", reason_code="place_match"),
    Pick(phrase_id="cafe5", reason_code="next_step"),
]


class FakePicker:
    model = "fake-flash"

    def __init__(self, result=None, fail=False):
        self.result = LLM_PICKS if result is None else result
        self.fail = fail
        self.calls = []

    def pick(self, level, places, candidates):
        self.calls.append((level, places, [c.id for c in candidates]))
        if self.fail:
            raise PhrasePickerError()
        return self.result


@pytest.fixture(autouse=True)
def empty_cache():
    recommendations.clear_cache()
    yield
    recommendations.clear_cache()


@pytest.fixture
def all_sets(db):
    seed(db, CONTENT)
    db.flush()


@pytest.fixture
def picker(client):
    picker = FakePicker()
    app.dependency_overrides[get_phrase_picker] = lambda: picker
    return picker


@pytest.fixture
def headers(make_user, auth_header):
    return auth_header(make_user())


def ask(client, headers, hangul=2, korean=2, places=("cafe", "transit")):
    return client.post(
        URL, headers=headers, json={"hangul": hangul, "korean": korean, "places": list(places)}
    )


def ids(response):
    return [item["phrase"]["id"] for item in response.json()["items"]]


def test_requires_auth(client, all_sets, picker):
    assert client.post(URL, json={"hangul": 0, "korean": 0, "places": []}).status_code == 401
    assert picker.calls == []


def test_llm_picks_full_phrases(client, all_sets, picker, headers):
    response = ask(client, headers)
    assert response.status_code == 200
    body = response.json()
    assert body["level"] == 3
    assert body["source"] == "llm"
    assert ids(response) == ["cafe2", "transit1", "cafe5"]
    assert [item["reason_code"] for item in body["items"]] == [
        "next_step",
        "place_match",
        "next_step",
    ]
    # 카드를 바로 열 수 있게 한마디 칸이 다 있다
    phrase = body["items"][0]["phrase"]
    assert phrase["set_code"] == "cafe"
    assert phrase["ko"] == "아이스 아메리카노 한 잔 주세요"
    assert {"kana", "ja", "when", "reply", "reply_kana", "reply_ja", "label"} <= set(phrase)
    # LLM 에는 선택한 장소 후보가 앞에 오고, 후보는 활성 한마디 전부
    level, places, candidate_ids = picker.calls[0]
    assert (level, places) == (3, ["cafe", "transit"])
    assert len(candidate_ids) == 24
    assert {i[:4] for i in candidate_ids[:12]} == {"cafe", "tran"}


def test_cache_calls_llm_once_per_input(client, all_sets, picker, headers):
    first = ask(client, headers, hangul=2, korean=2, places=["transit", "cafe"])
    second = ask(client, headers, hangul=2, korean=1, places=["cafe", "transit", "cafe"])
    assert first.json() == second.json()  # 같은 레벨(3)·같은 장소 조합
    assert len(picker.calls) == 1
    ask(client, headers, hangul=2, korean=2, places=["cafe"])
    assert len(picker.calls) == 2


@pytest.mark.parametrize(
    "result",
    [
        [{"phrase_id": "nope", "reason_code": "short_easy"}] + LLM_PICKS[:2],
        [LLM_PICKS[0], LLM_PICKS[0], LLM_PICKS[1]],
        LLM_PICKS[:2],
        LLM_PICKS + [Pick(phrase_id="q1", reason_code="short_easy")],
        [{"phrase_id": "q1", "reason_code": "because"}] + LLM_PICKS[:2],
        [{"phrase_id": "q1"}] + LLM_PICKS[:2],
        None,
        "cafe1",
    ],
    ids=["unknown-id", "duplicate", "two", "four", "bad-reason", "bad-shape", "none", "string"],
)
def test_invalid_output_falls_back_to_rule(client, all_sets, picker, headers, result):
    picker.result = result if result is not None else 0  # 0: 반복할 수 없는 값
    response = ask(client, headers, hangul=0, korean=0, places=["cafe"])
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "rule"
    assert body["level"] == 1
    assert ids(response) == ["cafe3", "cafe6", "cafe1"]
    # 규칙 결과는 캐시하지 않는다 (다음 요청은 LLM 을 다시 시도)
    ask(client, headers, hangul=0, korean=0, places=["cafe"])
    assert len(picker.calls) == 2


def test_timeout_falls_back_to_rule(client, all_sets, headers):
    # 실제 Gemini 구현이 SDK 시간 초과를 PhrasePickerError 로 바꾸고, 서비스는 규칙으로 대신한다
    picker = GeminiPhrasePicker(Settings(gemini_api_key="fake"))
    app.dependency_overrides[get_phrase_picker] = lambda: picker
    with patch("app.llm.gemini.genai.Client") as factory:
        generate = factory.return_value.__enter__.return_value.models.generate_content
        generate.side_effect = TimeoutError("deadline")
        response = ask(client, headers, hangul=1, korean=0, places=["convenience"])
    assert response.status_code == 200
    assert response.json()["source"] == "rule"
    assert ids(response) == ["cvs4", "cvs5", "cvs3"]
    assert generate.call_count == 1


def test_no_key_is_rule_without_network(client, all_sets, headers):
    app.dependency_overrides[get_phrase_picker] = lambda: GeminiPhrasePicker(
        Settings(gemini_api_key="")
    )
    with patch("app.llm.gemini.genai.Client") as factory:
        response = ask(client, headers)
        factory.assert_not_called()
    assert response.status_code == 200
    assert response.json()["source"] == "rule"
    assert len(response.json()["items"]) == 3


@pytest.mark.parametrize(
    "body",
    [
        {"hangul": 3, "korean": 0, "places": []},
        {"hangul": 0, "korean": -1, "places": []},
        {"hangul": 0, "places": []},
        {"hangul": 0, "korean": 0, "places": "cafe"},
    ],
)
def test_invalid_answers(client, all_sets, picker, headers, body):
    response = client.post(URL, headers=headers, json=body)
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    assert picker.calls == []


def test_unknown_place(client, all_sets, picker, headers):
    response = ask(client, headers, places=["cafe", "seoul_tower"])
    assert response.status_code == 422
    assert response.json() == {
        "code": "invalid_places",
        "message_ja": "行きたいところを選び直してください",
    }
    assert picker.calls == []


@pytest.mark.parametrize(
    ("hangul", "korean", "level"),
    [(0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 2), (2, 0, 2), (0, 2, 2), (2, 1, 3), (2, 2, 3)],
)
def test_level_rule(hangul, korean, level):
    assert level_of(hangul, korean) == level


@pytest.mark.parametrize(
    ("places", "expected"),
    [
        # 레벨1: 부탁·질문형 먼저, 그 안에서 짧고 대답도 짧은 순
        (["cafe"], ["cafe3", "cafe6", "cafe1"]),
        (["convenience"], ["cvs4", "cvs5", "cvs3"]),
        (["transit"], ["transit3", "transit5", "transit1"]),
        (["hackathon"], ["q1", "q3", "q2"]),
        # 여러 장소면 번갈아 고른다
        (["cafe", "transit"], ["cafe3", "transit3", "cafe6"]),
        (["hackathon", "cafe", "convenience", "transit"], ["q1", "cafe3", "cvs4"]),
    ],
)
def test_rule_level1(client, all_sets, headers, places, expected):
    app.dependency_overrides[get_phrase_picker] = lambda: FakePicker(fail=True)
    response = ask(client, headers, hangul=0, korean=0, places=places)
    assert ids(response) == expected
    assert all(chars(item["phrase"]["ko"]) <= 8 for item in response.json()["items"])


def test_rule_levels_differ(client, all_sets, headers):
    app.dependency_overrides[get_phrase_picker] = lambda: FakePicker(fail=True)
    level3 = ask(client, headers, hangul=2, korean=2, places=["cafe"])
    assert ids(level3) == ["cafe5", "cafe2", "cafe1"]
    assert {item["reason_code"] for item in level3.json()["items"]} == {"next_step"}
    level2 = ask(client, headers, hangul=1, korean=1, places=["cafe"])
    assert level2.json()["level"] == 2
    assert {item["reason_code"] for item in level2.json()["items"]} == {"place_match"}
    no_place = ask(client, headers, hangul=0, korean=0, places=[])
    assert no_place.status_code == 200
    assert len(set(ids(no_place))) == 3


def test_recommended_phrase_outside_hackathon_can_be_stamped(client, all_sets, picker, headers):
    phrase_id = ids(ask(client, headers))[0]
    assert phrase_id == "cafe2"
    response = client.post("/api/me/stamps", headers=headers, json={"phrase_id": phrase_id})
    assert response.status_code == 200
    progress = {p["set_code"]: p["count"] for p in response.json()["progress"]}
    assert progress["cafe"] == 1
    assert progress["hackathon"] == 0  # 해커톤 판 진행도는 그대로


def test_pick_schema_converts_with_sdk():
    schema = _transformers.t_schema(None, pick_response_schema(["q1", "cafe1"]))
    assert schema.type == types.Type.ARRAY
    assert schema.min_items == 3 and schema.max_items == 3
    assert schema.items.properties["phrase_id"].enum == ["q1", "cafe1"]
    assert schema.items.properties["reason_code"].enum == [
        "short_easy",
        "place_match",
        "reply_simple",
        "next_step",
    ]


def test_sdk_configuration():
    with patch("app.llm.gemini.genai.Client") as factory:
        client = factory.return_value.__enter__.return_value
        client.models.generate_content.return_value = SimpleNamespace(
            text=json.dumps([p.model_dump() for p in LLM_PICKS])
        )
        picker = GeminiPhrasePicker(Settings(gemini_api_key="fake"))
        assert picker.model == "gemini-3.5-flash-lite"
        assert picker.pick(1, ["cafe"], []) == LLM_PICKS
        options = factory.call_args.kwargs["http_options"]
        assert options.timeout == 10_000
        assert options.retry_options.attempts == 1
        arguments = client.models.generate_content.call_args.kwargs
        assert arguments["model"] == "gemini-3.5-flash-lite"
        assert json.loads(arguments["contents"]) == {
            "level": 1,
            "places": ["cafe"],
            "candidates": [],
        }
        assert arguments["config"].thinking_config.thinking_level == types.ThinkingLevel.MINIMAL


def test_request_reaches_http_layer(all_sets, db):
    # 요청 직전(HTTP 전송)까지 실제 SDK 코드를 통과하는지 확인한다. 전송은 가로채서 막는다.
    captured = {}

    class Sent(Exception):
        pass

    def fake_request(self, http_method, path, request_dict, http_options=None):
        captured.update(path=path, body=request_dict)
        raise Sent

    pool = recommendations.phrase_service.get_phrases(db, None).phrases
    candidates = recommendations.candidates_for(pool, ["cafe"])
    with patch.object(_api_client.BaseApiClient, "request", fake_request):
        with pytest.raises(PhrasePickerError) as raised:
            GeminiPhrasePicker(Settings(gemini_api_key="fake")).pick(1, ["cafe"], candidates)
    assert isinstance(raised.value.__cause__, Sent)
    assert captured["path"] == "models/gemini-3.5-flash-lite:generateContent"
    sent = json.dumps(captured["body"], ensure_ascii=False)
    # 후보에는 고르는 데 필요한 칸만 간다 (대답 원문·가나·사용 장면은 보내지 않는다)
    assert "머그컵" not in sent and "マシゴ" not in sent
    assert "마시고 갈게요" in sent


def test_failure_log_is_private():
    with (
        patch("app.llm.gemini.genai.Client") as factory,
        patch("app.llm.gemini.logger") as logger,
    ):
        factory.return_value.__enter__.return_value.models.generate_content.side_effect = (
            RuntimeError("private-response")
        )
        with pytest.raises(PhrasePickerError):
            GeminiPhrasePicker(Settings(gemini_api_key="fake")).pick(1, [], [])
    logger.warning.assert_called_once_with("phrase pick failed: %s", "RuntimeError")
