"""가동 중인 모의투자 계좌의 [초기화] — 500 으로 끝나던 자리 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹).

★무엇이 틀렸나 (2026-09-18 실측)★
    `POST /api/instances/{id}/reset-mock` 은 런타임을 이렇게 되돌렸다:

        if hasattr(mock, "balance"):
            mock.balance = 10_000_000.0
        if hasattr(mock, "holdings"):
            mock.holdings = {}

    그런데 `MockBroker.balance`·`holdings` 는 **읽기전용 property** 다(setter 가 없다).
    `hasattr` 은 getter 를 불러 True 를 돌려주고, 바로 다음 줄의 대입이
    `AttributeError: property 'balance' ... has no setter` 를 낸다 → 라우트는 500.

    그 앞줄에서 `config['mock_state']` 는 이미 지워 커밋한 뒤였다. 즉 고객 눈에는
    「초기화 실패」인데 DB 는 반쯤 지워졌고, 런타임은 **옛 잔고·보유 종목을 그대로**
    들고 있어 다음 저장에서 그 잔고가 되살아났다.

    PC 확인창은 그 반대를 약속하고 있었다 — 「초기화해도 멈추지 않고, 걸어 둔 전략이
    되돌아간 예수금으로 곧바로 다시 매매합니다」(`mockResetVerdict.ts`).

여기서 고정하는 계약:
  · 어댑터가 제 손으로 되돌린다(`MockBroker.reset()`) — 밖에서 property 에 대입하지 않는다
  · 되돌린 뒤 예수금은 그 계좌의 `seed_cash` 이고, 보유·주문·잔고 시계열은 빈다
  · 코인 모의 계좌는 DB 에도 적는다 — 안 적으면 다음 평가에서 옛 계좌가 다시 올라온다
  · 코인 규칙(수수료·수량 단위)은 되돌린 뒤에도 그대로다
  · 멈춰 있어 런타임을 못 만진 회는 예수금을 **지어내지 않는다**(`balance=None`)
"""

import pytest
from unittest.mock import MagicMock, patch

from app.adapters.mock_broker import MockBroker, PaperCryptoBroker
from app.engine.paper_account import Holding


# ── 어댑터 ────────────────────────────────────────────────────────────────

def _dirty(broker: MockBroker) -> None:
    """매매가 좀 오간 계좌로 더럽힌다."""
    broker.account.cash = 3_210_000.0
    broker.account.holdings["005930"] = Holding(code="005930", qty=10, avg_price=70_000.0)
    broker.account.realized_pnl = -123_456.0
    broker.account.closed_count = 4
    broker.account.trades = [{"code": "005930"}]
    broker.orders = [{"order_no": "1"}]
    broker.snapshots = [{"ts": "2026-09-18T00:00:00+00:00", "total_asset": 1.0}]


def test_property_assignment_still_raises():
    """★종전 방식이 왜 500 이었는지 못질한다★ setter 가 생기면 이 시험이 알려 준다."""
    broker = MockBroker()
    with pytest.raises(AttributeError):
        broker.balance = 10_000_000.0
    with pytest.raises(AttributeError):
        broker.holdings = {}


def test_reset_returns_seed_cash_and_empties_account():
    broker = MockBroker()
    _dirty(broker)

    cash = broker.reset()

    assert cash == 10_000_000.0
    assert broker.balance == 10_000_000.0
    assert broker.holdings == {}
    assert broker.orders == []
    assert broker.snapshots == []
    assert broker.account.realized_pnl == 0.0
    assert broker.account.closed_count == 0
    assert broker.account.trades == []


def test_reset_keeps_that_accounts_own_seed():
    """시드가 다른 계좌를 10,000,000 으로 «바꾸지» 않는다 — 처음 상태로 되돌린다."""
    broker = MockBroker(seed_cash=5_000_000.0)
    _dirty(broker)

    assert broker.reset() == 5_000_000.0
    assert broker.account.seed_cash == 5_000_000.0


def test_crypto_reset_keeps_crypto_rules():
    """되돌린 코인 계좌가 주식 규칙(정수 수량)으로 돌아가지 않는다."""
    broker = PaperCryptoBroker()
    assert broker.account.integer_qty is False  # 코인은 0.001 BTC 가 된다
    _dirty(broker)

    broker.reset()

    assert broker.account.integer_qty is False
    assert broker.account.min_order_amount > 0


def test_crypto_reset_saves_to_db():
    """★저장 안 하면 되돌리기가 없던 일이 된다★ 다음 평가가 `_load_from_db` 로 옛 계좌를 올린다."""
    broker = PaperCryptoBroker()
    saved = []
    broker._save_to_db = lambda: saved.append(broker.account.cash)  # type: ignore[method-assign]
    _dirty(broker)

    broker.reset()

    assert saved == [10_000_000.0]


# ── 라우트 ────────────────────────────────────────────────────────────────

def _inst(asset_class: str = "stock"):
    inst = MagicMock()
    inst.id = 7
    inst.is_mock = True
    inst.asset_class = asset_class
    inst.config = {"mock_state": {"account": {"cash": 3_210_000.0}}}
    return inst


async def _call_reset(inst, runtime):
    from app.api.routes.instances import reset_mock_state

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst
    user = MagicMock()
    user.id = 1

    with patch("app.api.routes.instances.instance_manager") as im:
        im._runtime = runtime
        return await reset_mock_state(7, current_user=user, db=db)


@pytest.mark.asyncio
async def test_running_mock_account_is_actually_reset():
    broker = MockBroker()
    _dirty(broker)
    rt = MagicMock()
    rt.broker = broker

    out = await _call_reset(_inst(), {7: rt})

    assert out["ok"] is True
    assert out["runtime_reset"] is True
    assert out["balance"] == 10_000_000.0
    # 말만 하지 않고 정말 되돌아갔는가
    assert broker.balance == 10_000_000.0
    assert broker.holdings == {}
    assert broker.orders == []
    assert broker.snapshots == []


@pytest.mark.asyncio
async def test_stopped_account_does_not_invent_a_balance():
    out = await _call_reset(_inst(), {})

    assert out["ok"] is True
    assert out["runtime_reset"] is False
    assert out["balance"] is None
    # 재지 않은 금액을 답이 적지 않는다(§178)
    assert "10,000,000" not in out["message"]


@pytest.mark.asyncio
async def test_db_mock_state_is_removed():
    inst = _inst()
    await _call_reset(inst, {})
    assert "mock_state" not in inst.config


@pytest.mark.asyncio
async def test_ccxt_style_bool_mock_attr_does_not_break():
    """`ccxt_adapter._mock` 은 **bool** 이다 — 그것을 계좌로 착각하면 안 된다."""
    broker = MockBroker()
    broker._mock = True  # type: ignore[attr-defined]
    _dirty(broker)
    rt = MagicMock()
    rt.broker = broker

    out = await _call_reset(_inst(), {7: rt})

    assert out["balance"] == 10_000_000.0
    assert broker.balance == 10_000_000.0


@pytest.mark.asyncio
async def test_real_account_is_still_refused():
    inst = _inst()
    inst.is_mock = False
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as e:
        await _call_reset(inst, {})
    assert e.value.status_code == 400


# ── 멈춰 있는 «DB 에 사는» 모의 계좌 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′³ᵃ) ─────────────────
#
# ★무엇이 틀렸나 (2026-09-18 · 소스로 셌다)★ 코인 모의 계좌는 `config['mock_state']`
# 가 아니라 DB `PaperAccountState`(사용자·자산군 단위)에 산다 —
# `UnifiedRegistry` 가 `asset_class='crypto'` + `is_mock` 이면
# `PaperCryptoBroker(user_id=...)` 를 주고, 그 어댑터는 `__init__` 에서
# `_load_from_db()` 로 그 행을 읽는다. 그래서 **멈춰 있는** 코인 계좌에서 이 라우트가
# 한 일은 사본 한 벌(`mock_state`)을 지운 것뿐인데, 답은
# 「되돌렸습니다 — 다음 시작 때 기본 예수금으로 시작합니다」였다. 다음 시작 때
# 올라오는 것은 **되돌리기 전 계좌 그대로**다 — 일어나지 않을 일을 약속했다(§178).
#
# 여기서 고정하는 계약:
#   · 못 되돌리는 회는 `ok:false` 이고 **아무것도 지우지 않는다**(반쯤 지우지 않는다)
#   · 그 답은 막다른 길이 아니다 — [시작] 뒤 다시 [초기화] 라는 **되는 길**을 적는다
#   · 주식 모의 계좌는 종전과 한 글자도 다르지 않다(그쪽은 `mock_state` 가 곧 계좌다)
#   · **가동 중인** 코인 계좌는 종전대로 되돌린다(`PaperCryptoBroker.reset` 이 DB 에 적는다)


@pytest.mark.asyncio
async def test_stopped_crypto_mock_is_refused_instead_of_promising():
    inst = _inst("crypto")

    out = await _call_reset(inst, {})

    assert out["ok"] is False
    assert out["runtime_reset"] is False
    assert out["balance"] is None
    # 일어나지 않을 일을 약속하지 않는다
    assert "되돌렸습니다" not in out["message"]
    # 막다른 길로 두지 않는다 — 되는 길을 적는다
    assert "[시작]" in out["message"] and "[초기화]" in out["message"]


@pytest.mark.asyncio
async def test_refused_round_does_not_half_delete():
    """거절한 회는 사본도 안 지운다 — 반쯤 지워 두면 무엇이 남았는지 아무도 모른다."""
    inst = _inst("crypto")

    await _call_reset(inst, {})

    assert "mock_state" in inst.config


@pytest.mark.asyncio
async def test_running_crypto_mock_is_still_reset():
    """가동 중이면 어댑터가 제 손으로 되돌리고 DB 에도 적는다 — 종전 그대로다."""
    broker = PaperCryptoBroker()
    saved = []
    broker._save_to_db = lambda: saved.append(broker.account.cash)  # type: ignore[method-assign]
    _dirty(broker)
    rt = MagicMock()
    rt.broker = broker

    out = await _call_reset(_inst("crypto"), {7: rt})

    assert out["ok"] is True
    assert out["runtime_reset"] is True
    assert out["balance"] == 10_000_000.0
    assert saved == [10_000_000.0]


@pytest.mark.asyncio
async def test_stopped_stock_mock_is_unchanged():
    """주식 모의 계좌는 `mock_state` 가 곧 계좌다 — 지우면 정말 되돌아간다."""
    inst = _inst("stock")

    out = await _call_reset(inst, {})

    assert out["ok"] is True
    assert "mock_state" not in inst.config
    assert "되돌렸습니다" in out["message"]


@pytest.mark.asyncio
async def test_unknown_asset_class_is_treated_as_stock():
    """자산군을 모르는 옛 행(NULL)은 주식으로 본다 — 코인이라고 단정하지 않는다."""
    inst = _inst("stock")
    inst.asset_class = None

    out = await _call_reset(inst, {})

    assert out["ok"] is True
