"""엔진 생존 표시 — 「엔진이 지금 살아 있는가」에 답하는 값.

★왜 이 값이 생겼나(2026-09-12 실측)★ 화면이 찍던 `last_check_at` 은 throttle
(글자까지 같은 점검 문장은 5분 동안 다시 쓰지 않는다) 때문에 장외에 최대 5분
뒤처진다. 그래서 30초마다 멀쩡히 도는 엔진이 5분째 멈춘 것처럼 보였고, 고객은
전략을 껐다 켰다. 이 값은 **throttle 과 무관하게** 루프가 돌 때마다 갱신된다.

여기서 못박는 것 — ①루프가 안 돌았으면 `None`(지어내지 않는다, §178)
②루프 한 바퀴가 값을 남긴다 ③목록 응답이 그 값을 싣는다 ④전략이 몇 개든 값은 하나다.
"""
import pytest

import app.engine.scheduled_strategy_engine as engine
from app.api.routes.scheduled_strategy import _with_engine_pulse


@pytest.fixture(autouse=True)
def _reset_pulse():
    """모듈 전역이라 테스트끼리 새지 않게 앞뒤로 되돌린다."""
    before = engine._LAST_POLL_MONO
    engine._LAST_POLL_MONO = None
    yield
    engine._LAST_POLL_MONO = before


def test_루프가_안_돌았으면_None_이다():
    """부팅 직후·엔진이 이 프로세스에 없을 때 「정상」이라고 하면 그게 거짓말이다(§178)."""
    assert engine.engine_poll_age_sec() is None


def test_한_바퀴_돌면_나이가_생기고_음수가_아니다():
    engine.mark_engine_poll()
    age = engine.engine_poll_age_sec()
    assert age is not None
    assert age >= 0


def test_단조시계라_시스템_시각이_뒤로_가도_음수가_안_나온다(monkeypatch):
    """벽시계였다면 시각 보정 한 번에 「-3초 전 확인」 같은 말이 나간다."""
    monkeypatch.setattr(engine.time, "monotonic", lambda: 100.0)
    engine.mark_engine_poll()
    monkeypatch.setattr(engine.time, "monotonic", lambda: 130.0)
    assert engine.engine_poll_age_sec() == 30


def test_목록_응답이_그_값을_싣는다():
    engine.mark_engine_poll()
    rows = _with_engine_pulse([{"id": 1}, {"id": 2}])
    assert all(r["engine_poll_age_sec"] is not None for r in rows)


def test_전략이_몇_개든_값은_하나다():
    """★DB 쓰기를 안 늘린다★ 전략마다 재는 값이 아니라 루프 하나가 갖는 값이다."""
    engine.mark_engine_poll()
    rows = _with_engine_pulse([{"id": i} for i in range(5)])
    assert len({r["engine_poll_age_sec"] for r in rows}) == 1


def test_루프가_안_돌았으면_목록도_None_을_싣는다():
    rows = _with_engine_pulse([{"id": 1}])
    assert rows[0]["engine_poll_age_sec"] is None


def test_엔진_조회가_터져도_목록은_내려간다(monkeypatch):
    """이 값 하나 때문에 전략 목록 전체가 500 이 되면 안 된다."""
    def _boom():
        raise RuntimeError("boom")
    monkeypatch.setattr(engine, "engine_poll_age_sec", _boom)
    rows = _with_engine_pulse([{"id": 1}])
    assert rows[0]["engine_poll_age_sec"] is None
