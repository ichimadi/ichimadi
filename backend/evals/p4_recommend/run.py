"""P4 맞춤 한마디 eval.

페르소나 케이스(cases.json)마다 실제 Gemini 를 N회 부르고,
규칙 기반 추천(baseline)과 같은 조건으로 비교한다.
DB 없이 content/ 파일에서 후보 풀을 만든다 (서비스와 같은 순서: 카테고리 순 → 파일 순).
서비스의 캐시는 쓰지 않는다 (모델 자체의 일관성을 보려고).

    python -m evals.p4_recommend.run --content ../content --runs 3 --out evals/p4_recommend
    python -m evals.p4_recommend.run --content ../content --rule-only   # 키 없이 규칙만

결과: <out>/results.json (원자료), <out>/report.md (docs/evals/p4-recommend.md 에 옮기는 표)
LLM 출력은 phrase_id 와 reason_code 뿐이라 결과 파일에 개인 정보나 생성 문장이 없다.
"""

import argparse
import json
import statistics
import time
from collections import Counter
from itertools import combinations
from pathlib import Path

from app.core.config import Settings
from app.llm.base import PhrasePickerError
from app.llm.gemini import GeminiPhrasePicker
from app.schemas.phrases import PhraseItem
from app.services.recommendations import (
    candidates_for,
    chars,
    level_of,
    rule_picks,
    valid_picks,
)

HERE = Path(__file__).resolve().parent
# 레벨1(한글을 못 읽고 한국어도 거의 모름) 추천은 한글 8자 이하만 통과 (풀 중앙값 7자)
LEVEL1_MAX_CHARS = 8
CHECKS = ("valid", "place", "level1_short", "level3_longer")
RATE_LIMIT_RETRIES = 4
RATE_LIMIT_WAIT_SECONDS = 30


def load_pool(content: Path) -> list[PhraseItem]:
    codes = [s["code"] for s in json.loads((content / "phrase_sets.json").read_text("utf-8"))]
    items = json.loads((content / "phrases.json").read_text("utf-8"))
    return [
        PhraseItem(
            id=it["id"],
            set_code=code,
            label=it["label"],
            ko=it["ko"],
            kana=it["kana"],
            ja=it["ja"],
            when=it["when"],
            reply=it["reply"],
            reply_kana=it["replyKana"],
            reply_ja=it["replyJa"],
        )
        for code in codes
        for it in items
        if it.get("set", "hackathon") == code
    ]


def check(level: int, places: list[str], ids: list[str] | None, pool: list[PhraseItem]):
    """케이스 기대 조건. 해당하지 않는 조건은 넣지 않는다."""
    if ids is None:
        return {"valid": False}
    by_id = {p.id: p for p in pool}
    picks = [by_id[i] for i in ids]
    result = {"valid": True}
    if places:
        result["place"] = sum(p.set_code in places for p in picks) >= 2
    if level == 1:
        result["level1_short"] = all(chars(p.ko) <= LEVEL1_MAX_CHARS for p in picks)
    if level == 3:
        preferred = [p for p in pool if not places or p.set_code in places]
        median = statistics.median(chars(p.ko) for p in preferred)
        result["level3_longer"] = statistics.mean(chars(p.ko) for p in picks) > median
    return result


def passed(checks: dict[str, bool]) -> bool:
    return all(checks.values())


def jaccard(a: list[str], b: list[str]) -> float:
    return len(set(a) & set(b)) / len(set(a) | set(b))


def call(picker, level, places, pool, pool_ids, sleep: float):
    """한 번 호출한다.

    무료 등급 분당 제한(429)은 모델 품질이 아니므로 기다렸다가 다시 시도하고 횟수를 남긴다.
    """
    limited = 0
    while True:
        started = time.perf_counter()
        try:
            raw = picker.pick(level, places, candidates_for(pool, places))
            latency_ms = round((time.perf_counter() - started) * 1000)
            picks = valid_picks(raw, pool_ids)
            return picks, latency_ms, None if picks else "invalid_output", limited
        except PhrasePickerError as exc:
            latency_ms = round((time.perf_counter() - started) * 1000)
            cause = exc.__cause__
            code = getattr(cause, "code", None)
            if code == 429 and limited < RATE_LIMIT_RETRIES:
                limited += 1
                print("rate limited, waiting", RATE_LIMIT_WAIT_SECONDS, "s", flush=True)
                time.sleep(RATE_LIMIT_WAIT_SECONDS)
                continue
            error = f"{type(cause).__name__}:{code}" if cause else "no_key"
            return None, latency_ms, error, limited


def run(cases, pool, runs: int, sleep: float, rule_only: bool, settings: Settings):
    picker = GeminiPhrasePicker(settings)
    pool_ids = {p.id for p in pool}
    out = []
    for case in cases:
        level = level_of(case["hangul"], case["korean"])
        places = case["places"]
        rule = [p.phrase_id for p in rule_picks(level, places, pool)]
        row = {
            **case,
            "level": level,
            "rule": {"ids": rule, "checks": check(level, places, rule, pool)},
            "llm": [],
        }
        for _ in range(0 if rule_only else runs):
            picks, latency_ms, error, limited = call(picker, level, places, pool, pool_ids, sleep)
            ids = [p.phrase_id for p in picks] if picks else None
            # 서비스 동작: LLM 이 못 주면 규칙으로 대신한다
            served = ids if ids else rule
            row["llm"].append(
                {
                    "ids": ids,
                    "reasons": [p.reason_code for p in picks] if picks else None,
                    "latency_ms": latency_ms,
                    "error": error,
                    "rate_limited_retries": limited,
                    "checks": check(level, places, ids, pool),
                    "served_checks": check(level, places, served, pool),
                }
            )
            print(case["id"], level, ids, error, f"{latency_ms}ms", flush=True)
            time.sleep(sleep)
        out.append(row)
    return out


def summarize(results):
    llm_runs = [r for row in results for r in row["llm"]]
    ok_runs = [r for r in llm_runs if r["ids"]]
    consistency = []
    identical = 0
    for row in results:
        sets = [r["ids"] for r in row["llm"] if r["ids"]]
        if len(sets) >= 2:
            consistency.append(statistics.mean(jaccard(a, b) for a, b in combinations(sets, 2)))
        if len(sets) == len(row["llm"]) >= 2 and all(set(s) == set(sets[0]) for s in sets):
            identical += 1
    latencies = [r["latency_ms"] for r in ok_runs]

    def rate(items, key, name=None):
        values = [
            (passed(i[key]) if name is None else i[key][name])
            for i in items
            if name is None or name in i[key]
        ]
        return (sum(values), len(values))

    return {
        "llm_runs": len(llm_runs),
        "llm_pass": rate(llm_runs, "checks"),
        "llm_checks": {c: rate(llm_runs, "checks", c) for c in CHECKS},
        "served_pass": rate(llm_runs, "served_checks"),
        "rule_pass": rate([row["rule"] for row in results], "checks"),
        "rule_checks": {c: rate([row["rule"] for row in results], "checks", c) for c in CHECKS},
        "consistency": statistics.mean(consistency) if consistency else None,
        "identical_cases": identical,
        "latency_median_ms": statistics.median(latencies) if latencies else None,
        "latency_max_ms": max(latencies) if latencies else None,
        "errors": Counter(r["error"] for r in llm_runs if r["error"]),
        "rate_limited_retries": sum(r["rate_limited_retries"] for r in llm_runs),
        "reasons": Counter(code for r in ok_runs for code in r["reasons"]),
    }


def pct(pair) -> str:
    n, total = pair
    return f"{n}/{total} ({n / total:.0%})" if total else "-"


def report(results, summary, pool, model: str, thinking: str) -> str:
    by_id = {p.id: p for p in pool}
    s = summary

    def show(ids):
        return " / ".join(by_id[i].ko for i in ids) if ids else "(무효)"

    lines = [
        f"모델 `{model}` · thinking `{thinking}` · 케이스 {len(results)}개 × "
        f"{s['llm_runs'] // max(len(results), 1)}회 = 호출 {s['llm_runs']}번",
        "",
        "| 방식 | 통과율 | 유효 출력 | 장소 일치 ≥2/3 | 레벨1 8자 이하 | 레벨3 긴 문장 "
        "| 일관성(3회 겹침) | 지연 중앙값 / 최대 |",
        "|---|---|---|---|---|---|---|---|",
        f"| Gemini 단독 | **{pct(s['llm_pass'])}** | {pct(s['llm_checks']['valid'])} "
        f"| {pct(s['llm_checks']['place'])} | {pct(s['llm_checks']['level1_short'])} "
        f"| {pct(s['llm_checks']['level3_longer'])} "
        f"| {s['consistency']:.2f} (같은 3개: {s['identical_cases']}/{len(results)}) "
        f"| {s['latency_median_ms'] / 1000:.2f}초 / {s['latency_max_ms'] / 1000:.2f}초 |"
        if s["consistency"] is not None
        else "| Gemini 단독 | (실행 안 함) | | | | | | |",
        f"| 규칙 기반 (baseline) | **{pct(s['rule_pass'])}** | {pct(s['rule_checks']['valid'])} "
        f"| {pct(s['rule_checks']['place'])} | {pct(s['rule_checks']['level1_short'])} "
        f"| {pct(s['rule_checks']['level3_longer'])} | 1.00 (결정적) | 즉시 |",
        f"| 서비스 (Gemini + 규칙 대체) | **{pct(s['served_pass'])}** | | | | | | |",
        "",
        "### 레벨별 통과율",
        "",
        "| 레벨 | 케이스 | Gemini 단독 | 규칙 기반 |",
        "|---|---|---|---|",
    ]
    for level in (1, 2, 3):
        rows = [row for row in results if row["level"] == level]
        runs = [r for row in rows for r in row["llm"]]
        llm = (sum(passed(r["checks"]) for r in runs), len(runs))
        rule = (sum(passed(row["rule"]["checks"]) for row in rows), len(rows))
        lines.append(f"| {level} | {len(rows)} | {pct(llm)} | {pct(rule)} |")
    lines += [
        "",
        "### 케이스별 추천",
        "",
        "| # | 페르소나 | 레벨 | 장소 | Gemini (가장 많이 나온 조합) | Gemini 통과 "
        "| 규칙 기반 | 규칙 통과 |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for row in results:
        valid = [tuple(r["ids"]) for r in row["llm"] if r["ids"]]
        common = Counter(tuple(sorted(v)) for v in valid).most_common(1)
        common_ids = None
        if common:
            common_ids = next(list(v) for v in valid if tuple(sorted(v)) == common[0][0])
        llm_ok = sum(passed(r["checks"]) for r in row["llm"])
        lines.append(
            f"| {row['id']} | {row['persona']} | {row['level']} | {', '.join(row['places'])} "
            f"| {show(common_ids)} | {llm_ok}/{len(row['llm'])} "
            f"| {show(row['rule']['ids'])} "
            f"| {'통과' if passed(row['rule']['checks']) else '실패'} |"
        )
    lines += [
        "",
        f"- Gemini 오류(재시도 후에도 실패): {dict(s['errors']) or '없음'}",
        f"- 무료 등급 분당 제한(429)으로 기다렸다가 다시 부른 횟수: {s['rate_limited_retries']}번 "
        "(지연에는 성공한 호출의 시간만 넣었다)",
        f"- Gemini 가 고른 이유 코드: {dict(s['reasons'])}",
    ]
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--content", type=Path, default=Path("/content"))
    parser.add_argument("--cases", type=Path, default=HERE / "cases.json")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument(
        "--sleep", type=float, default=2.0, help="호출 사이 대기(초), 무료 등급 분당 제한 대비"
    )
    parser.add_argument("--rule-only", action="store_true")
    parser.add_argument("--out", type=Path, default=HERE)
    args = parser.parse_args()

    settings = Settings()
    pool = load_pool(args.content)
    cases = json.loads(args.cases.read_text("utf-8"))
    results = run(cases, pool, args.runs, args.sleep, args.rule_only, settings)
    summary = summarize(results)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "results.json").write_text(
        json.dumps(
            {
                "model": settings.recommend_gemini_model,
                "thinking": settings.recommend_thinking_level,
                "summary": {
                    k: (dict(v) if isinstance(v, Counter) else v) for k, v in summary.items()
                },
                "cases": results,
            },
            ensure_ascii=False,
            indent=1,
        ),
        "utf-8",
    )
    text = report(
        results, summary, pool, settings.recommend_gemini_model, settings.recommend_thinking_level
    )
    (args.out / "report.md").write_text(text, "utf-8")
    print(text)


if __name__ == "__main__":
    main()
