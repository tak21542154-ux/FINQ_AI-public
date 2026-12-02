"""주식 인스턴스 「매수가능 현금」 — 없는 수를 지어내지 않는다 (§178).

배경(2026-09-05 조각 ㋿¹⁹⁵ᶠ′, 직전 회차가 소스로 실측한 그대로):
  폰 「주문」 매수 탭은 「얼마까지 살 수 있는지」를 한 줄도 말하지 않았다. 붙이려면
  **그 인스턴스 broker 의 현금**을 읽는 라우트가 있어야 하는데
  `grep -n '^@router' app/api/routes/instances.py` → 인스턴스별 잔고 라우트는
  `/{id}/crypto-balance` **하나뿐**이고 코인 전용이었다.
  `Account.cash_balance` 는 답이 아니다 — 인스턴스 주문은 그 게이트를 타지 않는다
  (`POST /api/instances/{id}/order` 가 broker 어댑터에 직행한다).

여기서 고정하는 계약:
  · 가동 중인 런타임 broker 의 `get_balance()` 만 읽는다 (READ-ONLY, 키 복호화 0회)
  · 브로커가 없으면 `reason="not_running"` 이고 금액은 **None** — 0 을 만들지 않는다
  · 코인·글로벌 거래소는 `use_crypto_balance` 로 넘긴다 (갈래를 겹치지 않는다)
  · 숫자로 읽히지 않는 값은 `None` 이고 `reason="unreadable_balance"`
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch


def _inst(asset_class="stock", is_mock=False):
    inst = MagicMock()
    inst.id = 7
    inst.broker_type = "kiwoom"
    inst.asset_class = asset_class
    inst.is_mock = is_mock
    return inst


async def _call(inst, runtime):
    from app.api.routes.instances import get_instance_stock_balance

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst
    user = MagicMock()
    user.id = 1

    with patch("app.api.routes.instances.instance_manager") as im:
        im._runtime = runtime
        return await get_instance_stock_balance(7, current_user=user, db=db)


def _rt(available_cash=0.0, total_asset=0.0, stock_value=0.0):
    bal = MagicMock()
    bal.available_cash = available_cash
    bal.total_asset = total_asset
    bal.stock_value = stock_value
    rt = MagicMock()
    rt.broker = MagicMock()
    rt.broker.get_balance = AsyncMock(return_value=bal)
    return rt


@pytest.mark.asyncio
async def test_reads_running_broker_cash():
    out = await _call(_inst(), {7: _rt(1_234_567.0, 3_000_000.0, 1_765_433.0)})
    assert out["available_cash"] == 1_234_567.0
    assert out["total_asset"] == 3_000_000.0
    assert out["stock_value"] == 1_765_433.0
    assert out["reason"] is None
    assert out["instance_id"] == 7


@pytest.mark.asyncio
async def test_not_running_says_so_instead_of_zero():
    """★0 을 만들지 않는다★ 중지된 계좌를 '살 돈이 0원' 으로 적으면 거짓이다."""
    out = await _call(_inst(), {})
    assert out["available_cash"] is None
    assert out["total_asset"] is None
    assert out["reason"] == "not_running"


@pytest.mark.asyncio
async def test_runtime_without_broker_is_not_running():
    rt = MagicMock()
    rt.broker = None
    out = await _call(_inst(), {7: rt})
    assert out["available_cash"] is None
    assert out["reason"] == "not_running"


@pytest.mark.parametrize("ac", ["crypto", "spot", "futures"])
@pytest.mark.asyncio
async def test_crypto_goes_to_the_other_route(ac):
    out = await _call(_inst(asset_class=ac), {7: _rt(999.0)})
    assert out["available_cash"] is None
    assert out["reason"] == "use_crypto_balance"


@pytest.mark.asyncio
async def test_broker_error_keeps_the_reason():
    """★증권사가 말한 것을 버리지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ)★

    종전에는 `error: RuntimeError` 만 남겨, 폰 [연결 확인] 이 그것을 그대로 옮겨
    「증권사가 알려 온 사유: error: RuntimeError」 라고 적었다 — 토큰 만료인지
    IP 미등록인지 브리지가 꺼진 것인지 고객이 읽을 길이 없었다.
    """
    rt = MagicMock()
    rt.broker = MagicMock()
    rt.broker.get_balance = AsyncMock(
        side_effect=RuntimeError("EGW00123 접근토큰이 만료되었습니다")
    )
    out = await _call(_inst(), {7: rt})
    assert out["available_cash"] is None
    assert out["reason"] == "error: RuntimeError: EGW00123 접근토큰이 만료되었습니다"


@pytest.mark.asyncio
async def test_broker_error_without_text_is_unchanged():
    """원문이 없는 회는 종전과 한 글자도 같다 — 빈 사유를 지어내지 않는다(§178)."""
    rt = MagicMock()
    rt.broker = MagicMock()
    rt.broker.get_balance = AsyncMock(side_effect=RuntimeError(""))
    out = await _call(_inst(), {7: rt})
    assert out["reason"] == "error: RuntimeError"


@pytest.mark.asyncio
async def test_broker_error_never_leaks_keys():
    """URL·긴 토큰은 한 글자도 안 나간다 — 사유 한 벌이 먼저 지운다."""
    rt = MagicMock()
    rt.broker = MagicMock()
    rt.broker.get_balance = AsyncMock(
        side_effect=RuntimeError(
            "balance failed https://openapi.koreainvestment.com/x?appkey=PS9aB3cD4eF5gH6iJ7kL8mN9oP0qR1sT"
        )
    )
    out = await _call(_inst(), {7: rt})
    assert "https://" not in out["reason"]
    assert "PS9aB3cD4eF5gH6iJ7kL8mN9oP0qR1sT" not in out["reason"]


@pytest.mark.asyncio
async def test_unreadable_cash_is_not_guessed():
    out = await _call(_inst(), {7: _rt("몰라요", 5.0)})
    assert out["available_cash"] is None
    assert out["reason"] == "unreadable_balance"
    # 읽힌 칸은 그대로 낸다 — 하나 못 읽었다고 나머지를 버리지 않는다.
    assert out["total_asset"] == 5.0


@pytest.mark.asyncio
async def test_zero_cash_is_a_real_answer():
    """실제로 0원인 계좌는 0원이라고 말한다 — 'not_running' 과 섞이면 안 된다."""
    out = await _call(_inst(), {7: _rt(0.0, 0.0, 0.0)})
    assert out["available_cash"] == 0.0
    assert out["reason"] is None


@pytest.mark.asyncio
async def test_mock_instance_is_labelled():
    out = await _call(_inst(is_mock=True), {7: _rt(10_000_000.0)})
    assert out["is_mock"] is True
    assert out["available_cash"] == 10_000_000.0


@pytest.mark.asyncio
async def test_cash_field_label_is_passed_through():
    """어댑터가 받은 이름표를 그대로 내보낸다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″)."""
    rt = _rt(1_000_000.0)
    rt.broker.get_balance.return_value.cash_field = "주문가능금액"
    rt.broker.get_balance.return_value.cash_field_expected = True
    out = await _call(_inst(), {7: rt})
    assert out["cash_field"] == "주문가능금액"
    assert out["cash_field_expected"] is True


@pytest.mark.asyncio
async def test_unlabelled_cash_says_so_instead_of_claiming_orderable():
    """옛 브리지 — 표식이 없다. 「주문가능금액이다」라고 단정하지 않는다(§178).

    ★금액은 그대로 낸다★ 지우면 고객은 프로그램이 고장 난 줄 안다.
    """
    rt = _rt(10_000_000.0)
    rt.broker.get_balance.return_value.cash_field = None
    rt.broker.get_balance.return_value.cash_field_expected = True
    out = await _call(_inst(), {7: rt})
    assert out["available_cash"] == 10_000_000.0
    assert out["cash_field"] is None
    assert out["cash_field_expected"] is True
    assert out["reason"] is None


@pytest.mark.asyncio
async def test_adapters_without_labels_stay_silent():
    """이름표를 다루지 않는 증권사에는 아무 말도 만들지 않는다."""
    out = await _call(_inst(), {7: _rt(1_000_000.0)})
    assert out["cash_field"] is None
    assert out["cash_field_expected"] is False


@pytest.mark.asyncio
async def test_not_running_carries_the_label_keys_too():
    """금액을 못 낸 회에도 키는 있다 — 화면이 없는 키를 더듬지 않게."""
    out = await _call(_inst(), {})
    assert out["cash_field"] is None
    assert out["cash_field_expected"] is False


def _rt_with_holdings(holdings, available_cash=0.0):
    rt = _rt(available_cash)
    rt.broker.get_holdings = AsyncMock(return_value=holdings)
    return rt


@pytest.mark.asyncio
async def test_holdings_are_included_when_broker_has_them():
    """조각 WO-D1(Q-180) — 서버 경로 인스턴스의 % 매도 버튼이 쓸 보유목록."""
    holdings = [
        {"code": "005930", "name": "삼성전자", "qty": 10, "avg_price": 70000.0,
         "cur_price": 75000.0, "pnl": 50000.0, "pnl_rate": 7.1, "eval_amount": 750000.0,
         "available": 7},
    ]
    out = await _call(_inst(), {7: _rt_with_holdings(holdings, 1_000_000.0)})
    assert out["holdings"] == [{
        "code": "005930", "name": "삼성전자", "quantity": 10, "avg_price": 70000.0,
        "current_price": 75000.0, "profit": 50000.0, "profit_rate": 7.1,
        "eval_amount": 750000.0, "sellable_qty": 7,
    }]


@pytest.mark.asyncio
async def test_holdings_without_available_omit_the_key():
    """매매가능수량을 못 받았으면 그 키를 아예 안 싣는다 — 0 으로 채우지 않는다(§178)."""
    holdings = [{"code": "005930", "name": "삼성전자", "qty": 10, "avg_price": 70000.0}]
    out = await _call(_inst(), {7: _rt_with_holdings(holdings)})
    assert "sellable_qty" not in out["holdings"][0]


@pytest.mark.asyncio
async def test_zero_qty_holdings_are_dropped():
    holdings = [{"code": "005930", "qty": 0}]
    out = await _call(_inst(), {7: _rt_with_holdings(holdings)})
    assert out["holdings"] == []


@pytest.mark.asyncio
async def test_holdings_none_when_broker_cannot_answer():
    """broker 의 `get_holdings` 가 던지면 '물어봤고 없다'(`[]`)가 아니라 `None` 이다."""
    rt = _rt(1_000_000.0)
    rt.broker.get_holdings = AsyncMock(side_effect=RuntimeError("boom"))
    out = await _call(_inst(), {7: rt})
    assert out["holdings"] is None


@pytest.mark.asyncio
async def test_holdings_none_when_broker_lacks_get_holdings():
    """어댑터가 이 메서드를 아예 안 가지면 `None` — 지어내지 않는다."""
    rt = _rt(1_000_000.0)
    del rt.broker.get_holdings  # MagicMock 은 getattr 로 뭐든 만들어내므로 명시적으로 지운다
    out = await _call(_inst(), {7: rt})
    assert out["holdings"] is None


@pytest.mark.asyncio
async def test_not_running_also_carries_holdings_key_as_none():
    out = await _call(_inst(), {})
    assert out["holdings"] is None


@pytest.mark.asyncio
async def test_missing_instance_is_404():
    from fastapi import HTTPException
    from app.api.routes.instances import get_instance_stock_balance

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = None
    with pytest.raises(HTTPException) as ei:
        await get_instance_stock_balance(7, current_user=MagicMock(), db=db)
    assert ei.value.status_code == 404
