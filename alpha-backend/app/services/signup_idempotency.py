"""가입 요청 멱등 — 같은 키로 두 번 들어온 가입이 «두 번 처리되지» 않게 한다.

★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ″). 추측 0건, 소스로 셌다★

폰 `src/api/client.ts` 의 `timedFetch` 는 20초 안에 답이 없으면 **같은 요청을 한 번
더 보낸다**(콜드스타트 재시도 — `RESEND_SAFE_PATHS` 에 `/api/auth/trial-signup` 이
들어 있다). 서버가 1차를 받아 계정을 만든 뒤 답만 못 준 회에는 2차가
`register_user` 의 유니크 제약에 걸려 **「이미 사용 중인 아이디입니다」(400)** 로
거절된다. 계정은 만들어졌는데 고객은 가입에 실패했다고 읽는다.

지금까지는 그 유니크 제약이 **우연히** 이중 생성을 막고 있었을 뿐이다. 요청을
식별하는 칸이 없었으므로,
  · 고객은 「실패」인지 「이미 됐음」인지 서버 응답만으로는 가를 수 없었고,
  · 아이디가 겹치지 않는 다른 가입 경로가 생기면 같은 사람이 두 번 만들어진다.

여기서 하는 일은 하나뿐이다 — **클라이언트가 만든 키로 1차의 결과를 붙잡아 뒀다가
2차에 같은 결과(토큰)를 그대로 돌려준다.** 그러면 재전송된 회에도 고객은 아무것도
하지 않고 그대로 앱에 들어간다.

★성공을 위장하지 않는다(§178)★
  · **성공한 결과만** 붙잡는다. 1차가 실패로 끝났으면 아무것도 남기지 않아 2차는
    평소 경로를 그대로 탄다 — 실패를 재생해 「원래 안 되는 것」으로 굳히지 않는다.
  · 기다림이 한도를 넘으면 멱등을 **포기하고** 평소 경로로 간다. 없는 결과를
    지어내지 않는다.
  · 키가 같아도 **아이디가 다르면** 붙잡아 둔 결과를 주지 않는다. 클라이언트가 키를
    잘못 재사용하면 남의 토큰이 나가는 자리가 되기 때문이다.

★프로세스 안에서만 산다★ 서버가 재시작하면 기억은 사라진다. 이 창은 재전송이
일어나는 «수십 초»를 덮으려는 것이고, 그 창을 넘어선 보장은 하지 않는다.
"""

from __future__ import annotations

import threading
import time
from contextlib import contextmanager
from typing import Any

# 붙잡아 두는 시간. 재전송은 수십 초 안에 일어난다 — 넉넉하되 짧게.
TTL_SEC = 15 * 60
# 1차가 끝나기를 기다리는 최대 시간. 이걸 넘기면 멱등을 포기한다(성능 안전판).
WAIT_SEC = 120.0
# 기억할 최대 개수(메모리 상한).
MAX_ENTRIES = 512
# 이보다 짧은 키는 «우연히 겹칠» 수 있어 받지 않는다 — 없는 것으로 본다.
MIN_KEY_LEN = 8
MAX_KEY_LEN = 128


class _Entry:
    __slots__ = ("lock", "owner", "result", "created")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.owner: str | None = None   # 결과를 만든 아이디
        self.result: Any = None
        self.created = time.monotonic()


_entries: dict[str, _Entry] = {}
_guard = threading.Lock()


def normalize_key(raw: Any) -> str | None:
    """클라이언트가 준 키를 쓸 수 있는 꼴로. 못 쓰면 `None`(= 멱등 없음)."""
    if not isinstance(raw, str):
        return None
    key = raw.strip()
    if not (MIN_KEY_LEN <= len(key) <= MAX_KEY_LEN):
        return None
    return key


def _purge() -> None:
    """`_guard` 를 쥔 채로만 부른다. 만료된 것과, 넘치면 오래된 것부터 버린다."""
    now = time.monotonic()
    for k in [k for k, e in _entries.items() if now - e.created > TTL_SEC and not e.lock.locked()]:
        _entries.pop(k, None)
    if len(_entries) <= MAX_ENTRIES:
        return
    # 처리 중인 것(잠긴 것)은 버리지 않는다 — 버리면 그 회의 멱등이 깨진다.
    droppable = sorted(
        (e.created, k) for k, e in _entries.items() if not e.lock.locked()
    )
    for _, k in droppable[: len(_entries) - MAX_ENTRIES]:
        _entries.pop(k, None)


class Slot:
    """한 키에 대한 자리. `cached_for()` 가 값을 주면 그걸 그대로 돌려주면 된다."""

    __slots__ = ("_entry",)

    def __init__(self, entry: _Entry) -> None:
        self._entry = entry

    def cached_for(self, owner: str) -> Any:
        """이 키로 이미 만들어 둔 결과. **아이디가 같을 때만** 준다."""
        if self._entry.result is None:
            return None
        if self._entry.owner != owner:
            return None
        return self._entry.result

    def store(self, owner: str, value: Any) -> None:
        """성공한 결과만 넣는다."""
        if value is None:
            return
        self._entry.owner = owner
        self._entry.result = value


@contextmanager
def slot(key: str):
    """이 키의 처리 자리를 잡는다. 같은 키가 동시에 들어오면 뒤엣것은 기다린다.

    기다림이 `WAIT_SEC` 를 넘으면 **멱등을 포기하고** 아무것도 기억하지 않는
    빈 자리를 준다 — 요청 자체는 평소대로 처리된다(오늘과 같은 동작).
    """
    with _guard:
        _purge()
        entry = _entries.get(key)
        if entry is None:
            entry = _Entry()
            _entries[key] = entry

    if not entry.lock.acquire(timeout=WAIT_SEC):
        yield Slot(_Entry())   # 붙잡아 두지 않는 일회용 자리
        return
    try:
        yield Slot(entry)
    finally:
        entry.lock.release()


def reset() -> None:
    """테스트용 — 기억을 비운다."""
    with _guard:
        _entries.clear()
