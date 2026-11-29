# API 명세 (설계)

> 상태: 설계 (구현 전) · 작성 2026-11-27 · 담당 태원
> 구현이 끝나면 계약의 원본은 [`docs/api/openapi.json`](../api/openapi.json)이다. 이 문서와 다르면 openapi.json이 맞다.
> 출발점: FE 요청서 "프론트가 필요한 API (제안)". 다른 점은 §10에 모았다.

## 공통

- 기본 경로 `/api`. 요청·응답 본문은 JSON(UTF-8).
- 인증이 필요한 API는 `Authorization: Bearer <access_token>`. 없거나 잘못되면 401 `unauthorized`.
- 에러 형식은 항상 `{"code": "...", "message_ja": "..."}`.
- 시각은 ISO 8601, UTC (`2026-11-29T05:00:00Z`).

| tag | 엔드포인트 | 인증 | 근거 |
|---|---|---|---|
| health | `GET /api/health` (있음) | – | |
| auth | `POST /api/auth/login` | – | ADR-001 |
| me | `GET /api/me` | ✓ | ADR-001 |
| me | `PUT /api/me/profile` | ✓ | ADR-001 |
| stamps | `GET /api/me/stamps` | ✓ | ADR-001, ADR-003 |
| stamps | `POST /api/me/stamps` | ✓ | ADR-001, ADR-003 |
| phrases | `GET /api/phrase-sets` | – | ADR-003 |
| phrases | `GET /api/phrases` | – | ADR-003 |
| names | `POST /api/names/suggest` | ✓ | ADR-004 |
| auth | `POST /api/auth/guest` (기본 꺼짐) | – | ADR-007 |
| stats | `GET /api/stats` | ✓ | P2 |

---

## 1. `POST /api/auth/login`: 로그인 (M1)

요청
```json
{ "login_id": "judge01", "password": "4821" }
```
서버가 `login_id`는 NFKC → trim → 소문자, `password`는 NFKC → trim 한 뒤 비교한다.

응답 200
```json
{ "access_token": "eyJ...", "token_type": "bearer", "account_id": "judge01", "expires_in": 259200 }
```

| status | code | message_ja |
|---|---|---|
| 401 | `invalid_credentials` | IDかパスワードが違います |

## 2. `GET /api/me`: 내 정보

응답 200
```json
{ "account_id": "judge01", "animal": null, "korean_name": null }
```
`animal`: `"tiger" | "rabbit" | "magpie" | "bear" | null`, `korean_name`: string | null.

`korean_name`: `null` = 아직 안 정함, `""` = 이름을 패스함(동물만 있는 도장), 그 밖 = 고른 한글 이름. FE는 `animal`과 `korean_name`이 둘 다 null이 아니면 한마디판, 아니면 설정 화면으로 간다.

## 3. `PUT /api/me/profile`: 동물·한국식 이름 저장

요청 (전체 덮어쓰기, 두 키 모두 필수)
```json
{ "animal": "tiger", "korean_name": "양자" }
```
`korean_name`은 null, `""`(이름 패스), 또는 `^[가-힣]{1,10}$` (앞뒤 공백은 서버가 지움. 공백만 있으면 `""`로 본다).

이름 패스 예: `{ "animal": "tiger", "korean_name": "" }`

응답 200: `GET /api/me`와 같은 모양.

| status | code | message_ja |
|---|---|---|
| 422 | `invalid_profile` | 動物か名前を確認してください |

## 4. `GET /api/me/stamps`: 도장 목록과 카테고리별 진행도 (M2, M7)

응답 200
```json
{
  "stamps": [
    { "phrase_id": "q1", "set_code": "hackathon", "stamped_at": "2026-11-29T05:00:00Z" },
    { "phrase_id": "q3", "set_code": "hackathon", "stamped_at": "2026-11-29T05:04:12Z" }
  ],
  "progress": [
    { "set_code": "hackathon", "count": 2, "total": 6, "completed": false }
  ]
}
```

- `stamps`: 활성 한마디만, `stamped_at` 오름차순. `set_code`는 FE가 카테고리별로 나누기 쉽게 같이 준다.
- `progress`: 활성 카테고리 **전부**, `phrase_sets.sort_order` 순. 도장이 없는 카테고리도 `count: 0`으로 들어간다.
- 완료(`completed`)는 카테고리별이다. 전체 완료 여부가 필요하면 FE가 `progress.every(p => p.completed)`로 계산한다.

## 4-1. `GET /api/me/summary`: 마이페이지

FE가 마이페이지 한 화면을 이 호출 하나로 그린다. 읽기 전용이다. 도장 모양 수정은 `PUT /api/me/profile`, 로그아웃은 FE가 토큰을 지운다.

응답 200
```json
{
  "account_id": "judge01",
  "animal": "tiger",
  "korean_name": "양자",
  "stamp_count": 1,
  "phrase_count": 24,
  "sets": [
    {
      "code": "hackathon", "name_ja": "ハッカソン会場", "count": 1, "total": 6, "completed": false,
      "stamps": [
        { "phrase_id": "q1", "label": "はじめまして", "ko": "어떤 앱인가요?", "stamped_at": "2026-11-29T05:00:00Z" }
      ]
    },
    { "code": "cafe", "name_ja": "カフェ", "count": 0, "total": 6, "completed": false, "stamps": [] }
  ]
}
```

- `account_id`, `animal`, `korean_name`: `GET /api/me`와 같다.
- `sets`: 활성 카테고리 **전부**, `sort_order` 순. 도장이 없는 카테고리도 `count: 0`, `stamps: []`로 들어간다. 지금 화면에 쓰지 않는 카테고리(`cafe` 등)를 숨기려면 FE가 `code`로 거른다.
- `sets[].stamps`: 그 카테고리에서 받은 도장, `stamped_at` 오름차순. 카드 내용 중 마이페이지에 보일 `label`, `ko`만 같이 준다.
- `stamp_count`, `phrase_count`: `sets`의 `count`, `total` 합. 비활성 한마디·카테고리는 어디에도 세지 않는다.
- `completed` 규칙은 `GET /api/me/stamps`의 `progress`와 같다.

## 5. `POST /api/me/stamps`: 도장 받기 (M6 「알아들었어요」, M7)

요청
```json
{ "phrase_id": "q1" }
```

응답 200: `GET /api/me/stamps`와 같은 모양 (저장 뒤 전체).

| status | code | message_ja |
|---|---|---|
| 404 | `unknown_phrase` | この一言は見つかりませんでした |

- **멱등**: 이미 받은 도장이면 첫 시각을 그대로 두고 같은 응답 200.
- `stamped_at`은 서버 시각이다. FE가 보내도 지금은 무시한다(보류 H-1).

## 6. `GET /api/phrase-sets`: 카테고리 목록

응답 200
```json
{
  "phrase_sets": [
    { "code": "hackathon", "name_ja": "ハッカソン会場", "phrase_count": 6 }
  ]
}
```
활성 카테고리만, `sort_order` 순. 인증 없음(공개 콘텐츠).

## 7. `GET /api/phrases?set_code=hackathon`: 한마디 목록

| 쿼리 | 필수 | 설명 |
|---|---|---|
| `set_code` | 아니오 | 없으면 활성 한마디 전부 |

응답 200
```json
{
  "phrases": [
    {
      "id": "q1",
      "set_code": "hackathon",
      "label": "はじめまして",
      "ko": "어떤 앱인가요?",
      "kana": "オットン エビンガヨ?",
      "ja": "どんなアプリですか？",
      "when": "他のチームのブースに初めて行ったとき",
      "reply": "일본인을 위한 ○○ 앱이에요",
      "reply_kana": "イルボニヌル ウィハン ○○ エビエヨ",
      "reply_ja": "日本人のための○○アプリです"
    }
  ]
}
```

| status | code | message_ja |
|---|---|---|
| 404 | `unknown_phrase_set` | このカテゴリは見つかりませんでした |

- 필드 이름은 FE `Phrase` 타입(`phrases.json`)과 같게 하되 API 규칙대로 snake_case(`replyKana` → `reply_kana`)로 쓴다. FE `src/api/`에서 한 번 바꾼다.
- 순서: 카테고리 안 `sort_order` 순.
- 응답에 `Cache-Control: public, max-age=300`을 단다. 문장은 고정 콘텐츠라서다.
- **FE 사용 방식(제안)**: 로그인 직후 `/me`, `/me/stamps`와 같이 한 번 받아 두고, 실패하면 번들의 `phrases.json`을 쓴다. 카드 탭 때는 네트워크를 기다리지 않는다.

## 8. `POST /api/names/suggest`: 한국식 이름 후보 (LLM)

FE의 `NameGenerator = (fullName) => Promise<NameCandidate[]>`(`frontend/src/core/types.ts`)를 그대로 서버로 옮긴 모양이다.

요청
```json
{ "ja_name": "田中 陽子" }
```

| 필드 | 규칙 |
|---|---|
| `ja_name` | 일본 이름 **전체(성+이름)**. 서버가 NFKC → trim → 연속 공백을 하나로 바꾼 뒤 1~30자여야 한다. 이름만 넣어도 된다 |

응답 200 (`name`, `note`는 FE `NameCandidate {name, note?}`와 같은 이름)
```json
{
  "candidates": [
    { "name": "전양자", "note": "「田」と「陽子」の韓国語読み" },
    { "name": "전요코", "note": "「田」を韓国の姓に、名前は音のまま" },
    { "name": "전서연", "note": "「陽子」の明るい印象に近い韓国の名前" }
  ]
}
```

- `candidates`는 항상 3개다. `name`은 `^[가-힣]{1,10}$`, 서로 다르다. `note`는 왜 이 이름인지(일본어, 1~40자).
- 짓는 규칙: **성에서 한 글자를 골라 한국 성처럼 + 이름을 한국 이름처럼**. 성이 없으면 이름만 한국식으로. 자세한 프롬프트 규칙은 [구성 계획](backend-architecture.md) §6.
- 같은 `ja_name`(정규화 기준)이면 같은 후보가 나온다(서버 캐시).
- 서버는 LLM을 최대 `NAME_SUGGEST_TIMEOUT_SECONDS`(기본 10초, API 최소값) 기다린다. FE는 3초 뒤 자체 규칙으로 대신한다.
- 한글로 넣은 이름은 FE가 서버를 부르지 않고 그대로 쓴다(`hangulName()`). 서버는 따로 처리하지 않는다.

| status | code | message_ja | FE 동작 |
|---|---|---|---|
| 422 | `invalid_ja_name` | 名前を確認してください | 입력 안내 |
| 503 | `name_suggest_unavailable` | いまは候補を作れません | **임시 규칙(`temporaryNameGenerator`)으로 후보를 보여 준다** |

FE는 서버 구현을 `NameGenerator`로 감싸 `main.tsx`에서 바꿔 끼운다. 503·3초 초과·네트워크 오류면 같은 자리에서 `temporaryNameGenerator`로 대비한다. 고른 이름은 기존대로 `PUT /api/me/profile`로 저장한다.

FE 설정 화면은 입력이 멈추고 500ms 뒤에 이름 짓기를 부른다(디바운스). 그래서 입력 중간값(`田中`, `田中 陽`)으로도 요청이 갈 수 있다. 서버는 인증·캐시·30자 제한으로 감당한다.

## 9. 공통 401

```json
{ "code": "unauthorized", "message_ja": "ログインが必要です。" }
```
토큰 없음, 형식 오류, 서명 불일치, 만료, 계정 없음 모두 같다.

## 10. FE 요청서와 다른 점

| FE 요청서 | 이 명세 | 근거 |
|---|---|---|
| 도장 응답 `{stamps}` | `{stamps, progress[]}`, 도장마다 `set_code` | ADR-001, ADR-003 (카테고리별 완료) |
| 요청에 `stamped_at`, FE 시각으로 저장 | 서버 시각, 요청 필드 없음 | 보류 H-1 |
| 로그인 응답 | `expires_in` 추가 | 선택적으로 사용 |
| 토큰 12시간 이상 | 72시간 | 행사 기간 전체 |
| 한마디 문장 API 필요 없음 | `GET /api/phrase-sets`, `GET /api/phrases` 추가 | ADR-003 |
| 이름 후보 API 필요 없음 | `POST /api/names/suggest` 추가 (LLM), 응답은 FE `NameCandidate {name, note}` 모양 | ADR-004 |
| `korean_name` 한글 1~10자 | `""`(이름 패스)도 허용 | FE PR #2 |
| 한마디 필드 | `label` 포함 | FE PR #2 |
| 마이페이지 API 없음 | `GET /api/me/summary` 추가 (읽기 전용, 한 번에 한 화면) | 태원 2026-11-28 |
| `GET /api/stats` (P2) | §12로 구현 | 승환 담당 |
| (없음) | `POST /api/auth/guest` 추가 (기본 꺼짐) | ADR-007 |

## 11. `POST /api/auth/guest`: 게스트 계정 (QR 공용 주소, 기본 꺼짐)

QR에 아이디·비밀번호가 없는 공용 주소로 들어온 사람마다 계정을 하나 만들어 로그인시킨다. 결정과 트레이드오프는 [ADR-007](../adr/ADR-007-guest-accounts.md).

인증 없음, 요청 본문 없음.

응답 200: 로그인(§1)과 같은 모양
```json
{ "access_token": "eyJ...", "token_type": "bearer", "account_id": "guest-0a1b2c3d4e5f", "expires_in": 259200 }
```

| status | code | message_ja | FE 동작 |
|---|---|---|---|
| 403 | `guest_disabled` | ゲストでは始められません | 조용히 로그인 화면 (404·405도 같다: 이 API가 아직 없는 서버) |
| 503 | `guest_limit_reached` | ゲストの人数が上限に達しました | 문구를 보이고 로그인 화면 |
| 503 | `guest_unavailable` | ゲストを作れませんでした。もう一度お試しください | 문구를 보이고 로그인 화면 |

- 서버 설정: `GUEST_ACCOUNTS_ENABLED`(기본 `false`), `GUEST_MAX_ACCOUNTS`(기본 500, `guest-`로 시작하는 계정 수, `0`이면 새 게스트를 받지 않음). 상한 확인과 생성은 advisory lock으로 한 명씩 차례로 한다.
- 게스트 계정은 `POST /api/names/suggest`에서 캐시에 없는 이름을 **20번까지만** 생성한다. 넘으면 503 `name_suggest_unavailable`이고 FE는 임시 규칙으로 대신한다(캐시에 있는 이름은 세지 않는다).
- 계정은 `role = spare`, `login_id = guest-` + 무작위 12자리 16진수다. 비밀번호가 없어서(`password_hash = '!'`) `POST /api/auth/login`으로는 들어갈 수 없고, 토큰이 전부다(72시간).
- 통계(§12)는 `spare`를 세므로 게스트도 센다.
- FE는 해시(`#login=`)도 저장된 로그인도 없이 열렸을 때만 부른다. QR 카드나 저장된 로그인이 먼저다.

## 12. `GET /api/stats`: 「n명이 통했어요」 통계 (P2)

인증 필요. 쿼리 `set_code`(선택)를 주면 그 카테고리의 한마디·도장만 센다. 없으면 활성 카테고리 전부.

응답 200
```json
{
  "event": { "participants": 12, "stamped_users": 9, "stamps": 31 },
  "phrases": [
    { "phrase_id": "q1", "set_code": "hackathon", "understood_count": 7 },
    { "phrase_id": "q2", "set_code": "hackathon", "understood_count": 0 }
  ]
}
```

| status | code | message_ja |
|---|---|---|
| 401 | `unauthorized` | ログインが必要です。 |
| 404 | `unknown_phrase_set` | このカテゴリは見つかりませんでした |

- 센 대상은 `role`이 `judge`·`spare`인 계정뿐이다. `team`·`demo`는 섞이지 않는다.
- `phrases`: 활성 한마디를 카테고리 순서, 카테고리 안 순서로 **전부**. 아무도 받지 못한 한마디는 `understood_count: 0`이다.
- `understood_count`: 그 한마디의 도장을 받은 계정 수 (도장은 계정당 한마디에 하나). 「n명이 통했어요」의 n.
- 활성이 아닌 한마디·카테고리의 도장은 `understood_count`뿐 아니라 `stamped_users`·`stamps`에서도 뺀다.
- `event.participants`: 집계 대상 계정 수. 도장이 없어도 세고 `set_code`와 상관없다. `stamped_users`: 도장을 하나라도 받은 계정 수, `stamps`: 도장 수의 합. 이 둘은 `set_code`를 주면 그 카테고리 안에서 센다.
- 발표용 더미 데이터는 `backend/scripts/seed_demo_stats.py`(`--count`, `--remove`). 더미는 `spare`라 실제 통계에 섞이므로 끝나면 `--remove`로 지운다.
