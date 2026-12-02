"""★[중지] 가 «보유 코인 청산»에 실패한 사실이 고객 화면까지 닿는가★

왜 이 파일이 있나(2026-09-26 · 소스로 셌다 · 추측 0건):
  변동성돌파·모멘텀 코인 전략의 `on_stop()` 은 포지션을 들고 있으면 **실돈
  시장가 매도**를 낸다. 그 매도가 거절되거나 그 앞뒤가 터져도 stop 라우트는 늘
  「중지 완료」였다 — 전략은 꺼졌는데 코인은 거래소에 남고, 이제 그것을 팔아 줄
  전략도 없다. 그리드의 «취소 실패» 는 2026-09-13 에 고쳐졌는데(`84fd9b78d`)
  형제인 이 «청산 실패» 갈래에는 그 고침이 안 왔다.

여기서 세 가지를 못박는다:
  ⑴ 판정 — `coin_stop_exit_note()` 가 여섯 갈래를 §178 대로 가른다.
  ⑵ 동작 — 실제 러너의 `on_stop()` 을 가짜 어댑터로 돌려 표가 진짜 채워지는지.
  ⑶ 배선 — stop 라우트가 그 표를 폰이 이미 읽는 칸으로 내보내는지(소스 대조).
"""
import sys
import os
import asyncio
import pytest
from unittest.mock import AsyncMock, MagicMock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.services.coin_strategy_engine import (
    MomentumCoinStrategy,
    VolatilityBreakoutStrategy,
    StrategyState,
    coin_stop_exit_note,
)
from app.adapters.crypto_base import CryptoBalance, CryptoOrderResult


# ── ⑴ 판정 ────────────────────────────────────────────────────────────────

def test_표가_없으면_아무_말도_안_한다():
    """러너가 이 워커에 없거나(운영 워커는 둘이다) 포지션이 없었다 → 모른다."""
    assert coin_stop_exit_note(None) is None
    assert coin_stop_exit_note("nope") is None


def test_팔렸으면_할_말이_없다():
    assert coin_stop_exit_note(
        {"attempted": True, "volume": 0.5, "sold": True, "error": None, "message": None}
    ) is None


def test_낸_적이_없으면_없는_일을_말하지_않는다():
    """`volume <= 0` — 팔 것이 애초에 없었다. 「남았다」고 하면 거짓이다(§178)."""
    assert coin_stop_exit_note(
        {"attempted": False, "volume": None, "sold": False, "error": None, "message": None}
    ) is None


def test_거절되면_남아_있다고_그대로_적는다():
    note = coin_stop_exit_note(
        {"attempted": True, "volume": 0.5, "sold": False,
         "error": None, "message": "주문 가능 수량 부족"}
    )
    assert note is not None
    assert "그대로 남아 있습니다" in note
    # 거래소가 준 사유를 **원문 그대로** 싣는다 — 우리 진단을 짓지 않는다.
    assert "주문 가능 수량 부족" in note


def test_거절_사유가_없으면_괄호를_짓지_않는다():
    note = coin_stop_exit_note(
        {"attempted": True, "volume": 0.5, "sold": False, "error": None, "message": None}
    )
    assert note is not None and "거래소 응답" not in note


def test_도중에_끊기면_단정하지_않는다():
    """팔렸다고도 남았다고도 하지 않는다 — 확인을 청한다(§178)."""
    note = coin_stop_exit_note(
        {"attempted": True, "volume": 0.5, "sold": False,
         "error": "timeout", "message": None}
    )
    assert note is not None
    assert "확인하지 못했습니다" in note
    assert "그대로 남아 있습니다" not in note


def test_팔린_뒤에_터진_회는_경보를_세우지_않는다():
    """매도는 성공했는데 그 뒤(일지 기록 등)가 터진 회. 팔린 것은 팔린 것이다."""
    assert coin_stop_exit_note(
        {"attempted": True, "volume": 0.5, "sold": True, "error": "db down", "message": None}
    ) is None


def test_원인을_지어내지_않는다():
    """「키가 끊겼습니다」 같은 우리 진단을 붙이지 않는다."""
    note = coin_stop_exit_note(
        {"attempted": True, "volume": 1, "sold": False, "error": None, "message": None}
    )
    for 금지 in ("키가 끊", "API 키", "점검 중", "네트워크"):
        assert 금지 not in note


# ── ⑵ 동작 — 진짜 러너를 돌린다 ───────────────────────────────────────────

def _state(kind: str) -> StrategyState:
    st = StrategyState(strategy_id=1, user_id=42, market="KRW-BTC",
                       exchange="upbit", strategy_type=kind, config={})
    st.internal["position"] = {"entry_price": 100.0}
    return st


def _adapter(sell_result=None, sell_exc=None) -> MagicMock:
    a = MagicMock()
    a.get_balance = AsyncMock(return_value=[CryptoBalance(currency="BTC", balance=0.5, locked=0)])
    if sell_exc is not None:
        a.sell_market = AsyncMock(side_effect=sell_exc)
    else:
        a.sell_market = AsyncMock(return_value=sell_result)
    return a


@pytest.mark.parametrize("cls,kind", [
    (VolatilityBreakoutStrategy, "volatility_breakout"),
    (MomentumCoinStrategy, "momentum_coin"),
])
def test_청산이_거절되면_두_전략_다_표에_남는다(cls, kind, monkeypatch):
    st = _state(kind)
    runner = cls(_adapter(CryptoOrderResult(success=False, message="잔고 부족")), st)
    monkeypatch.setattr(runner, "_record_order", lambda **kw: None)
    asyncio.get_event_loop_policy().new_event_loop().run_until_complete(runner.on_stop())

    rep = st.internal.get("stop_exit")
    assert rep is not None, "표가 아예 안 남았다 — 라우트가 읽을 것이 없다"
    assert rep["attempted"] is True and rep["sold"] is False
    assert rep["volume"] == 0.5 and rep["message"] == "잔고 부족"
    assert "그대로 남아 있습니다" in coin_stop_exit_note(rep)


@pytest.mark.parametrize("cls,kind", [
    (VolatilityBreakoutStrategy, "volatility_breakout"),
    (MomentumCoinStrategy, "momentum_coin"),
])
def test_청산이_성공하면_두_전략_다_조용하다(cls, kind, monkeypatch):
    st = _state(kind)
    runner = cls(_adapter(CryptoOrderResult(success=True, order_id="o1")), st)
    monkeypatch.setattr(runner, "_record_order", lambda **kw: None)
    asyncio.get_event_loop_policy().new_event_loop().run_until_complete(runner.on_stop())

    rep = st.internal["stop_exit"]
    assert rep["sold"] is True
    assert coin_stop_exit_note(rep) is None


@pytest.mark.parametrize("cls,kind", [
    (VolatilityBreakoutStrategy, "volatility_breakout"),
    (MomentumCoinStrategy, "momentum_coin"),
])
def test_청산이_터지면_사유가_표에_남는다(cls, kind, monkeypatch):
    st = _state(kind)
    runner = cls(_adapter(sell_exc=RuntimeError("upstream 503")), st)
    monkeypatch.setattr(runner, "_record_order", lambda **kw: None)
    asyncio.get_event_loop_policy().new_event_loop().run_until_complete(runner.on_stop())

    rep = st.internal["stop_exit"]
    assert rep["error"] and "503" in rep["error"]
    assert "확인하지 못했습니다" in coin_stop_exit_note(rep)


@pytest.mark.parametrize("cls,kind", [
    (VolatilityBreakoutStrategy, "volatility_breakout"),
    (MomentumCoinStrategy, "momentum_coin"),
])
def test_포지션이_없으면_표를_만들지도_않는다(cls, kind, monkeypatch):
    """★§178★ 포지션이 없으면 청산 시도 자체가 없다 — 없는 표를 지어내지 않는다."""
    st = StrategyState(strategy_id=1, user_id=42, market="KRW-BTC",
                       exchange="upbit", strategy_type=kind, config={})
    runner = cls(_adapter(CryptoOrderResult(success=True)), st)
    monkeypatch.setattr(runner, "_record_order", lambda **kw: None)
    asyncio.get_event_loop_policy().new_event_loop().run_until_complete(runner.on_stop())
    assert "stop_exit" not in st.internal


@pytest.mark.parametrize("cls,kind", [
    (VolatilityBreakoutStrategy, "volatility_breakout"),
    (MomentumCoinStrategy, "momentum_coin"),
])
def test_주문_동작은_한_줄도_안_바뀐다(cls, kind, monkeypatch):
    """실자금 경로 보호 — 같은 호출·같은 인자·**한 번**이다(재시도를 넣지 않았다)."""
    st = _state(kind)
    a = _adapter(CryptoOrderResult(success=False, message="x"))
    runner = cls(a, st)
    monkeypatch.setattr(runner, "_record_order", lambda **kw: None)
    asyncio.get_event_loop_policy().new_event_loop().run_until_complete(runner.on_stop())
    a.sell_market.assert_awaited_once_with("KRW-BTC", 0.5)


# ── ⑶ 배선 — 라우트가 폰이 이미 읽는 칸으로 내보내는가 ────────────────────

def _route_src() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    p = os.path.join(here, "..", "app", "api", "routes", "crypto.py")
    with open(p, encoding="utf-8") as f:
        return f.read()


def test_라우트가_표를_읽어_같은_칸으로_내보낸다():
    src = _route_src()
    assert 'get("stop_exit")' in src, "라우트가 표를 안 읽는다 — 고객에게 안 닿는다"
    # ★새 칸을 만들지 않았다★ 폰이 이미 읽는 `open_orders_note` 한 칸으로 말한다.
    assert "coin_stop_exit_note(exit_report)" in src
    assert "open_orders_note = (" in src


def test_취소_쪽_문장이_먼저다():
    """한 전략은 갈래가 하나뿐이지만, 둘이 서면 취소 쪽이 이긴다 — 순서를 못박는다."""
    src = _route_src()
    assert "coin_stop_cancel_note(cancel_report) or coin_stop_exit_note(exit_report)" in src
