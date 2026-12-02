"""[중지] 를 눌렀을 때 «거래소에 주문이 남았는가» 를 고객에게 말해 주는 자리.

BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ — 그리드 중지의 취소 실패가 매매일지에만 남고
라우트는 늘 「중지 완료」를 돌려주던 것.
"""
import asyncio

from app.services.coin_strategy_engine import (
    GridStrategy,
    StrategyState,
    coin_stop_cancel_note,
)


class _Order:
    def __init__(self, order_id, side="bid", price=100.0, volume=1.0):
        self.order_id = order_id
        self.side = side
        self.price = price
        self.volume = volume
        self.remaining_volume = volume


class _Result:
    def __init__(self, success, message=""):
        self.success = success
        self.message = message


class _Adapter:
    is_mock = True

    def __init__(self, orders, cancel):
        self._orders = orders
        self._cancel = cancel
        self.cancel_calls = []

    async def get_open_orders(self, market):
        if isinstance(self._orders, Exception):
            raise self._orders
        return self._orders

    async def cancel_order(self, order_id):
        self.cancel_calls.append(order_id)
        r = self._cancel(order_id)
        if isinstance(r, Exception):
            raise r
        return r


def _run_stop(adapter):
    state = StrategyState(strategy_id=1, user_id=1, strategy_type="grid")
    state.config = {"grid_upper": 2, "grid_lower": 1, "grid_count": 2, "grid_amount_krw": 1000}
    runner = GridStrategy(adapter, state)
    runner.state.internal["grid_orders"] = {}
    asyncio.run(runner.on_stop())
    return state.internal.get("stop_cancel")


# ── 문장 고르기 (순수) ────────────────────────────────────────

def test_전부_취소된_회는_할_말이_없다():
    assert coin_stop_cancel_note(
        {"checked": True, "found": 3, "canceled": 3, "failed": 0, "error": None}
    ) is None


def test_미체결이_애초에_0건이면_할_말이_없다():
    assert coin_stop_cancel_note(
        {"checked": True, "found": 0, "canceled": 0, "failed": 0, "error": None}
    ) is None


def test_취소_실패가_있으면_몇_건인지_그대로_적는다():
    note = coin_stop_cancel_note(
        {"checked": True, "found": 3, "canceled": 1, "failed": 2, "error": None}
    )
    assert note is not None
    assert "2건" in note
    assert "거래소" in note


def test_조회를_못_했으면_남았다고도_없다고도_단정하지_않는다():
    note = coin_stop_cancel_note(
        {"checked": False, "found": None, "canceled": 0, "failed": 0, "error": None}
    )
    assert note is not None
    assert "확인하지 못했습니다" in note


def test_도중에_끊긴_회도_모른다로_말한다():
    note = coin_stop_cancel_note(
        {"checked": True, "found": 2, "canceled": 1, "failed": 0, "error": "boom"}
    )
    assert note is not None
    assert "확인하지 못했습니다" in note


def test_표가_없으면_아무_말도_하지_않는다():
    # 러너가 다른 워커에 있어 이 프로세스는 취소를 시도한 적이 없다.
    assert coin_stop_cancel_note(None) is None
    assert coin_stop_cancel_note("stopped") is None


# ── 그리드가 실제로 그 표를 남기는가 ──────────────────────────

def test_그리드_중지는_취소_성공_실패를_세어_남긴다():
    adapter = _Adapter(
        [_Order("A"), _Order("B", side="ask"), _Order("C")],
        lambda oid: _Result(oid != "B", "" if oid != "B" else "이미 체결됨"),
    )
    report = _run_stop(adapter)
    assert adapter.cancel_calls == ["A", "B", "C"]   # 취소 «동작» 은 그대로다
    assert report == {"checked": True, "found": 3, "canceled": 2, "failed": 1, "error": None}
    assert "1건" in (coin_stop_cancel_note(report) or "")


def test_취소가_예외를_던진_건도_실패로_센다():
    adapter = _Adapter(
        [_Order("A"), _Order("B")],
        lambda oid: RuntimeError("timeout") if oid == "A" else _Result(True),
    )
    report = _run_stop(adapter)
    assert report["failed"] == 1 and report["canceled"] == 1
    assert adapter.cancel_calls == ["A", "B"]   # 실패해도 다음 건을 계속 취소한다


def test_목록_조회가_죽으면_checked_가_False_로_남는다():
    adapter = _Adapter(RuntimeError("exchange down"), lambda oid: _Result(True))
    report = _run_stop(adapter)
    assert report["checked"] is False
    assert report["found"] is None          # 모르는 건수를 0 이라고 적지 않는다
    assert report["error"] == "exchange down"
    assert "확인하지 못했습니다" in (coin_stop_cancel_note(report) or "")
