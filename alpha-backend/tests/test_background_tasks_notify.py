"""체결 알림과 시세 재구독이 «보내는 중에» 조용히 사라지지 않는지 못질한다.

── 왜 (2026-09-17 · BACKLOG ᵇᵍˡ-c¹) ───────────────────────────────────────
앞 두 회차가 `main.py` 의 lifespan 루프 23개와 «돈이 걸린» 다섯 곳을 덮었다.
남은 자리를 다시 셌더니 **고객이 바로 겪는** 둘이 남아 있었다.

  ⑴ `trade_telegram_notifier.schedule_async_notify` — 주문 엔진이 체결을 확정한
     직후 부르는 자리다(`order_engine.py:564`). `loop.create_task(...)` 의 반환값을
     아무도 안 잡아, 이벤트 루프가 약한 참조만 들고 있는 동안 GC 가 **보내는 중인**
     알림을 가져갈 수 있다. 체결 알림은 **재시도가 없다** — 사라지면 고객은 자기
     주문이 체결된 줄을 영영 모른다. 게다가 호출부의 `except` 는 «예약» 실패만
     잡으므로, 알림 안에서 터진 예외는 Task 에 갇혀 아무 데도 안 찍혔다.
  ⑵ `kis_websocket.resubscribe_symbol` — stale 종목 자동복구 cron 이 부르는
     자리다(`live_price_cache.request_resync`). 태스크가 사라져도 이 함수는 이미
     `True` 를 돌려준 뒤라 복구 통계는 「성공」으로 세는데, 종목은 stale 인 채로
     남아 고객 화면은 멈춘 값을 계속 보여 준다.
  ⑶ `scheduled_strategy_engine._spawn_fill_poll` — 예약매매 체결 확정 재폴링.
     사라지면 그 예약 행은 「주문중」에서 재기동 때까지 안 움직인다.
  ⑷ `scheduled_strategy_engine` 의 Circuit Breaker 알림 — 전략은 **이미 paused 로
     커밋된 뒤**다. 알림이 사라지면 고객은 자기 전략이 멈춘 줄 모른 채 돌고 있는
     줄 안다(자동 재개도 없다).

★동작은 안 바꿨다(§178)★ 참조를 붙들고 끝난 사유를 로그로 남기기만 한다.
다시 안 보낸다 — 체결 알림을 두 번 보내면 고객이 두 번 체결된 줄 안다.
"""
from __future__ import annotations

import asyncio
import inspect
import logging
import re

import pytest

from app.core import background_tasks as bg


@pytest.fixture(autouse=True)
def _clean():
    bg._TRACKED.clear()
    yield
    bg._TRACKED.clear()


def _live_source(mod) -> str:
    """주석을 뺀 본문 — 경위를 적은 주석에도 그 낱말이 나오므로 세면 안 된다."""
    src = inspect.getsource(mod)
    src = re.sub(r"^\s*#.*$", "", src, flags=re.M)
    return re.sub(r'"""[\s\S]*?"""', "", src)


# ── ⑴ 체결 알림 ────────────────────────────────────────────────────────────
def test_체결알림이_참조를_붙든다():
    from app.services import trade_telegram_notifier

    src = _live_source(trade_telegram_notifier)
    assert "_spawn_bg(" in src, "체결 알림이 참조 없이 떠 있으면 GC 가 가져갈 수 있다"
    assert "loop.create_task(" not in src, \
        "체결 알림은 재시도가 없다 — 사라지면 고객은 체결된 줄을 영영 모른다"


@pytest.mark.asyncio
async def test_체결알림을_띄우면_집합이_들고_있다(monkeypatch):
    """실제 호출 경로로 재 본다 — 소스 훑개만으로는 «불렸는가» 를 못 잰다."""
    from app.services import trade_telegram_notifier as tn

    started = asyncio.Event()

    async def _fake_async(*args, **kwargs):
        started.set()
        await asyncio.sleep(3600)

    monkeypatch.setattr(tn, "notify_trade_execution_async", _fake_async)

    tn.schedule_async_notify(
        user_id=7, side="buy", stock_name="삼성전자", stock_code="005930",
        qty=10, price=70000.0,
    )
    assert bg.tracked_count() == 1, "붙들지 않으면 보내는 중에 사라질 수 있다"
    task = next(iter(bg._TRACKED))
    assert task.get_name() == "trade-notify:7:005930", \
        "죽었을 때 «누구의 어느 종목» 알림이 죽었는지 말할 수 있어야 한다"

    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


@pytest.mark.asyncio
async def test_체결알림이_터지면_에러로_남는다(monkeypatch, caplog):
    """★여기가 핵심이다★ 종전에는 Task 안에 갇혀 아무 데도 안 찍혔다."""
    from app.services import trade_telegram_notifier as tn

    async def _boom(*args, **kwargs):
        raise RuntimeError("텔레그램 API 429")

    monkeypatch.setattr(tn, "notify_trade_execution_async", _boom)

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        tn.schedule_async_notify(
            user_id=7, side="sell", stock_name="카카오", stock_code="035720",
            qty=3, price=50000.0,
        )
        task = next(iter(bg._TRACKED))
        with pytest.raises(RuntimeError):
            await task
        await asyncio.sleep(0)

    assert "trade-notify:7:035720" in caplog.text, "어느 알림이 죽었는지 말해야 한다"
    assert "텔레그램 API 429" in caplog.text, "왜 죽었는지 말해야 한다"
    assert "다시 시도하지 않습니다" in caplog.text, "보낸 줄로 읽히면 안 된다"


@pytest.mark.asyncio
async def test_체결알림을_두번_보내지_않는다(monkeypatch):
    """★재시도를 붙이면 고객이 두 번 체결된 줄 안다★ 한 번 호출 = 한 번."""
    from app.services import trade_telegram_notifier as tn

    calls: list[int] = []

    async def _boom(*args, **kwargs):
        calls.append(1)
        raise RuntimeError("끊김")

    monkeypatch.setattr(tn, "notify_trade_execution_async", _boom)

    tn.schedule_async_notify(
        user_id=1, side="buy", stock_name="네이버", stock_code="035420",
        qty=1, price=200000.0,
    )
    task = next(iter(bg._TRACKED))
    with pytest.raises(RuntimeError):
        await task
    await asyncio.sleep(0.05)
    assert calls == [1], "되살리면 안 된다"
    assert bg.tracked_count() == 0, "끝난 태스크는 집합에서 빠져야 한다"


def test_루프가_없으면_종전대로_동기로_보낸다(monkeypatch):
    """엔진 hook 이 러닝 루프 밖에서 부르는 갈래 — 여기는 손대지 않았다."""
    from app.services import trade_telegram_notifier as tn

    sent: list[tuple] = []
    monkeypatch.setattr(
        tn, "notify_trade_execution",
        lambda *a, **k: sent.append(a) or None,
    )

    tn.schedule_async_notify(
        user_id=2, side="buy", stock_name="LG", stock_code="003550",
        qty=1, price=80000.0,
    )
    assert len(sent) == 1, "루프가 없으면 동기 호출이 그대로여야 한다"
    assert bg.tracked_count() == 0


# ── ⑵ 시세 재구독 ──────────────────────────────────────────────────────────
def test_시세_재구독이_참조를_붙든다():
    from app.services import kis_websocket

    src = _live_source(kis_websocket)
    assert '_spawn_bg(coro, f"kis-resubscribe:{symbol}"' in src
    assert "loop.create_task(coro)" not in src, \
        "재구독이 사라지면 복구 통계는 「성공」인데 고객 화면은 멈춘 값을 계속 본다"


@pytest.mark.asyncio
async def test_재구독을_띄우면_집합이_들고_있다(monkeypatch):
    from app.services import kis_websocket as kw

    class _Svc:
        async def subscribe(self, symbol):
            await asyncio.sleep(3600)

    monkeypatch.setattr(kw, "_service", _Svc())

    assert kw.resubscribe_symbol("005930") is True
    assert bg.tracked_count() == 1
    task = next(iter(bg._TRACKED))
    assert task.get_name() == "kis-resubscribe:005930"
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


@pytest.mark.asyncio
async def test_재구독이_터지면_에러로_남는다(monkeypatch, caplog):
    from app.services import kis_websocket as kw

    class _Svc:
        async def subscribe(self, symbol):
            raise RuntimeError("KIS WS 승인키 만료")

    monkeypatch.setattr(kw, "_service", _Svc())

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        assert kw.resubscribe_symbol("035720") is True
        task = next(iter(bg._TRACKED))
        with pytest.raises(RuntimeError):
            await task
        await asyncio.sleep(0)

    assert "kis-resubscribe:035720" in caplog.text
    assert "KIS WS 승인키 만료" in caplog.text


def test_서비스가_없으면_정직하게_False(monkeypatch):
    """★§178★ 없는 것을 «했다» 고 하지 않는다 — 이 갈래는 그대로다."""
    from app.services import kis_websocket as kw

    monkeypatch.setattr(kw, "_service", None)
    assert kw.resubscribe_symbol("005930") is False
    assert bg.tracked_count() == 0


# ── ⑶⑷ 예약매매 체결 재폴링 · 서킷브레이커 알림 ────────────────────────────
def test_예약매매_재폴링과_CB알림이_참조를_붙든다():
    from app.engine import scheduled_strategy_engine as sse

    src = _live_source(sse)
    flat = re.sub(r"\s+", " ", src)
    assert "_spawn_bg( _poll_fill_confirm(execution_id, broker, order_no)" in flat
    assert "_spawn_bg( _cb_notify_safe(title, body, uid)" in flat
    assert "get_running_loop().create_task(" not in src,         "재폴링이 사라지면 예약 행은 「주문중」에 갇히고, CB 알림이 사라지면 "        "고객은 전략이 멈춘 줄 모른다"


@pytest.mark.asyncio
async def test_재폴링을_띄우면_집합이_들고_있다(monkeypatch):
    from app.engine import scheduled_strategy_engine as sse

    async def _fake_poll(execution_id, broker, order_no):
        await asyncio.sleep(3600)

    monkeypatch.setattr(sse, "_poll_fill_confirm", _fake_poll)

    class _Broker:
        def get_order_fills(self, *a, **k):
            return []

    sse._spawn_fill_poll(42, _Broker(), "0001234")
    assert bg.tracked_count() == 1
    task = next(iter(bg._TRACKED))
    assert task.get_name() == "fill-poll:42",         "죽었을 때 «어느 예약 행» 이 「주문중」에 갇혔는지 말할 수 있어야 한다"
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


def test_브로커가_체결조회를_못하면_종전대로_생략한다():
    """★§178★ 가짜 filled 승격 금지 — 이 갈래는 손대지 않았다."""
    from app.engine import scheduled_strategy_engine as sse

    class _NoFills:
        pass

    sse._spawn_fill_poll(42, _NoFills(), "0001234")
    sse._spawn_fill_poll(None, _NoFills(), "0001234")
    assert bg.tracked_count() == 0


def test_루프가_없으면_재폴링을_종전대로_생략한다():
    """러닝 루프 밖 — 재기동 대사가 확정한다. 여기도 그대로다."""
    from app.engine import scheduled_strategy_engine as sse

    class _Broker:
        def get_order_fills(self, *a, **k):
            return []

    sse._spawn_fill_poll(42, _Broker(), "0001234")  # 러닝 루프 없음(동기 시험)
    assert bg.tracked_count() == 0
