"""`_engine_lost()` — 「고객이 켜 둔 코인 전략의 러너가 **확실히** 사라졌는가」

★왜 이 판정이 따로 필요한가(2026-09-10 실측)★
러너는 `CoinStrategyManager._runners` 라는 **프로세스별 메모리**에 살고, 운영은
워커를 둘 띄운다(`alpha-backend/Dockerfile:35` `--workers 2`). 그래서
`runtime is None` 하나만 보고 「멈췄다」고 하면 **멀쩡히 도는 전략**에도
⛔ 를 띄우게 된다 — 반대쪽 거짓말이다(§178 은 양쪽 다 금지).

여기서는 확실한 것 하나만 못박는다: 이 프로세스가 [시작] 시각보다 **뒤에** 떴을
때만 True.
"""
from datetime import datetime, timedelta, timezone

from app.api.routes.crypto import _PROCESS_STARTED_AT, _engine_lost


class _FakeRuntime:
    status = "running"


def _iso(dt: datetime) -> str:
    return dt.isoformat()


def test_러너가_이_프로세스에_있으면_사라진_것이_아니다():
    before = _iso(_PROCESS_STARTED_AT - timedelta(hours=1))
    assert _engine_lost(_FakeRuntime(), {"started_at": before}) is False


def test_이_프로세스가_시작보다_뒤에_떴으면_확실히_사라진_것이다():
    # 재시작 전에 누른 [시작] — 지금 살아 있는 어떤 워커에도 남아 있을 수 없다.
    before = _iso(_PROCESS_STARTED_AT - timedelta(hours=1))
    assert _engine_lost(None, {"started_at": before}) is True


def test_이_프로세스가_뜬_뒤에_시작했으면_단정하지_않는다():
    # ★다른 워커가 그 [시작] 을 받았을 수 있다★ — 워커가 둘이다.
    after = _iso(_PROCESS_STARTED_AT + timedelta(minutes=5))
    assert _engine_lost(None, {"started_at": after}) is False


def test_started_at이_없거나_망가졌으면_단정하지_않는다():
    assert _engine_lost(None, {}) is False
    assert _engine_lost(None, {"started_at": ""}) is False
    assert _engine_lost(None, {"started_at": "어제"}) is False
    assert _engine_lost(None, {"started_at": 1234567890}) is False


def test_타임존이_없는_기록도_UTC로_읽는다():
    # 옛 기록이 naive 로 들어가 있어도 비교가 터지면 안 된다(TypeError).
    naive = (_PROCESS_STARTED_AT - timedelta(hours=1)).replace(tzinfo=None).isoformat()
    assert _engine_lost(None, {"started_at": naive}) is True
