"""키움 브리지 현금의 **이름표** — 못 받았으면 못 받았다고 말한다 (§178).

배경(2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ — BACKLOG 가 「백엔드 어댑터도 같은 자리를 읽는다」로
열어 둔 자리):
  브리지 `/balance` 의 `deposit` 키에는 두 가지가 들어올 수 있다.
  · 지금 브리지: `opw00001` 의 **주문가능금액** + `deposit_field="주문가능금액"` 동봉
    (`broker_bridge/balance_cache.py` `DEPOSIT_FIELD_ORDERABLE`).
  · 옛 브리지: `opw00018` 의 **추정예탁자산**(현금 + 보유주식 평가금액 = 계좌 총액)이
    같은 키를 덮어썼고, 표식은 없었다.
  브리지는 exe 로 따로 깔리고 자동 업데이트가 없어 **옛 버전이 고객 PC 에 섞여 돈다.**
  데스크톱은 이미 `depositFieldTrust` 로 이 둘을 갈랐는데, 백엔드 어댑터는
  `available_cash = deposit` 하나로 뭉개고 있었다.

여기서 고정하는 계약:
  · 표식이 오면 `cash_field` 에 **그대로** 담는다(고쳐 부르지 않는다)
  · 표식이 없으면 `cash_field is None` — 「주문가능금액이다」라고 단정하지 않는다
  · `cash_field_expected` 는 이 경로에서 언제나 True — 「표식이 없다」가 답이 되게 한다
  · **금액은 한 원도 바뀌지 않는다** (이 조각은 이름표만 얹는다)
"""

import pytest
from unittest.mock import AsyncMock

from app.adapters.broker_base import AccountBalance
from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker, _cash_field


def _broker(payload: dict) -> KiwoomBridgeBroker:
    b = KiwoomBridgeBroker(is_mock=False)
    b._get = AsyncMock(return_value=payload)  # type: ignore[method-assign]
    return b


# ─── 순수 판정 ──────────────────────────────────────────────
def test_label_is_carried_as_is():
    assert _cash_field({"deposit": 100, "deposit_field": "주문가능금액"}) == "주문가능금액"


def test_camel_case_label_is_read_too():
    assert _cash_field({"deposit": 100, "depositField": "주문가능금액"}) == "주문가능금액"


@pytest.mark.parametrize("payload", [
    {"deposit": 100},                      # 옛 브리지 — 표식 자체가 없다
    {"deposit": 100, "deposit_field": ""},  # 빈 문자열은 표식이 아니다
    {"deposit": 100, "deposit_field": "  "},
    {"deposit": 100, "deposit_field": 7},   # 문자열이 아닌 것은 읽지 않는다
])
def test_no_label_stays_unknown(payload):
    assert _cash_field(payload) is None


def test_label_does_not_get_pinned_on_the_other_key():
    """`available_cash` 키로 온 수에는 브리지가 표식을 붙여 보낸 적이 없다.

    거기에 `deposit_field` 를 갖다 붙이면 **받은 적 없는 이름표를 지어내는 것**이다.
    """
    assert _cash_field({"available_cash": 500, "deposit_field": "주문가능금액"}) is None


# ─── 어댑터 ────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_get_balance_carries_the_label():
    b = _broker({"ok": True, "deposit": 1_234_567, "deposit_field": "주문가능금액"})
    bal = await b.get_balance()
    assert bal.available_cash == 1_234_567
    assert bal.cash_field == "주문가능금액"
    assert bal.cash_field_expected is True


@pytest.mark.asyncio
async def test_old_bridge_gets_no_label_but_keeps_the_number():
    """★숫자를 지우지 않는다★ 지우면 고객은 프로그램이 고장 난 줄 안다."""
    b = _broker({"ok": True, "deposit": 10_000_000})
    bal = await b.get_balance()
    assert bal.available_cash == 10_000_000
    assert bal.cash_field is None
    assert bal.cash_field_expected is True


@pytest.mark.asyncio
async def test_failed_response_says_nothing_about_the_label():
    """★뜻은 그대로 — 실패한 회는 이름표를 지어내지 않는다★

    종전에는 그 회가 `AccountBalance()`(총자산·예수금 모두 0원)로 내려왔고 이
    시험이 그 0원을 못 박고 있었다. 「0원 거짓말」을 닫으면서(일곱째 어댑터 ·
    `test_kiwoom_bridge_balance.py`) 그 회는 ★사유를 담은 예외★ 가 됐다 —
    이름표가 안 실린다는 사실은 그대로이고, 숨기지 않고 고쳐 적는다(§178).
    """
    b = _broker({"ok": False})
    with pytest.raises(RuntimeError):
        await b.get_balance()


def test_other_adapters_are_not_dragged_in():
    """이름표를 다루지 않는 어댑터는 종전 그대로다 — 없는 사정을 만들지 않는다."""
    bal = AccountBalance(available_cash=1000)
    assert bal.cash_field is None
    assert bal.cash_field_expected is False
