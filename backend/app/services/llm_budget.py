"""게스트 계정이 이름 후보 LLM(캐시에 없는 입력)을 부를 수 있는 횟수 (ADR-007).

게스트 토큰은 로그인 없이 얻을 수 있어서, 제한이 없으면 누구나 유료 LLM 을 반복해서 부를 수 있다.
계정마다 이만큼만 허용하고, 넘으면 503 name_suggest_unavailable 로 답한다.
(FE는 503 이면 임시 규칙으로 대신한다.)
서버 프로세스가 하나라서 메모리로 센다. 재시작하면 0부터 다시 센다.
"""

import threading

GUEST_LLM_CALLS = 20

_used: dict[int, int] = {}
_lock = threading.Lock()


def spend(user_id: int) -> bool:
    """한 번 쓴다. 남은 게 없으면 False."""
    with _lock:
        used = _used.get(user_id, 0)
        if used >= GUEST_LLM_CALLS:
            return False
        _used[user_id] = used + 1
        return True


def reset() -> None:
    with _lock:
        _used.clear()
