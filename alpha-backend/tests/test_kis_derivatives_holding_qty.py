"""KisDerivativesBroker 보유 포지션 줄이 상속받은 `get_holding_qty` 를 탈 수 있는가.

★왜 냈나(2026-10-04 · 조각 ᵏⁱˢᵍᵉᵗʰᵒˡᵈᵠᵗʸ)★ 해외주식에서 ⟪같은 모양의 어긋남⟫ 이
실제로 빨강으로 드러났다(`175aad370`) — 상속본 `HantuBroker.get_holding_qty` 는
보유 줄의 `h["qty"]` 를 ★대괄호로★ 읽는데(`hantu_broker.py:383`) 해외 어댑터 줄에는
`quantity` 만 있어 ★`KeyError`★ 였다. 그 자리를 엔진이 `except Exception` 으로 받아
경고만 남기고 지나갔기 때문에(`scheduled_strategy_engine` fill 교차확인) 그 자산군은
★그 보조 확인을 한 번도 받지 못했다★.

★같은 상속본을 타는 형제를 전수로 셌다(§178)★
  `grep -rn 'def get_holding_qty' app/` → 정의는 ⟪`hantu_broker.py:370` 한 곳⟫ 이고
  `BrokerAdapter`(`broker_base.py`)에는 이 메서드가 ★없다★. 엔진은
  `hasattr(broker, "get_holding_qty")` 로 가린다(`scheduled_strategy_engine.py:1457`)
  → 이 메서드를 ★실제로 타는 어댑터는 `HantuBroker` 와 그 서브클래스 둘뿐이다★
  (`KisOverseasBroker`·`KisDerivativesBroker` · `grep '^class ' app/adapters/*.py`).
  나머지(`kiwoom_bridge_broker`·`toss_broker`·`nh_broker`·`db_broker`·`samsung`·
  `mirae`·`daishin`·`ebest`)는 `BrokerAdapter` 직속이라 `hasattr` 가 False 로
  건너뛴다 — 고객 화면이 안 바뀌므로 손대지 않는다. `koscom_adapter` 는 위임뿐이고
  역시 이 메서드를 갖지 않는다.
  ⟹ ★남아 있던 어긋남은 `KisDerivativesBroker` 하나였다★ 그 보유 줄은
  `symbol`·`code`·`name`·`quantity`·`side`·`avg_price`·`current_price`·`pnl` 로
  ★`qty` 가 없었다★ → 「국내선물옵션」 고객의 fill 교차확인이 매번 `KeyError`.

★선물·옵션은 ⟪매도 진입(숏)⟫ 이 있다 — 주식과 다른 위험이다★ 같은 종목에 숏
3계약이 있는데 다른 전략의 ⟪롱 2계약 진입⟫ 주문이 acked 라면, 그 `3` 은 엔진의
`held >= need` 를 ★통과시켜 ‹아직 안 된 체결›을 확정으로 위조한다★(§178).

★그런데 부호로는 못 가린다 — 세어 보고 알았다★ 이 줄을 읽는
`/api/account/holdings` 는 `qty` 를 **먼저** 보고(`account.py:562`) `qty <= 0` 인
줄을 버린다. 음수를 실으면 ⟪숏 포지션이 고객 계좌 화면에서 통째로 사라진다⟫ —
그 라우트는 「수량 부호로 추론하지 않는다」를 못으로 박아 두었다(`account.py:451`).
⟹ 줄에는 `quantity` 와 ★똑같은 절대값★ 을 싣고(라우트가 읽는 수가 한 자도 안 바뀐다),
방향은 ★`get_holding_qty` override 가 `side` 로 가린다★ — 숏이 걸린 종목은
`None`(판단 불가)이다. `0`(미보유 확정)이라 말하면 거짓이다 — 포지션은 실제로 있다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.kis_derivatives_broker import KisDerivativesBroker


def _broker(payload):
    import time as _t

    b = KisDerivativesBroker(is_mock=True, asset_class="kr_futures")
    b.token = "tok"
    b.token_expires_at = _t.time() + 86400
    b.app_key = b.app_secret = "x"
    b.account_no = "1234567801"

    async def _get(*_a, **_kw):
        resp = MagicMock()
        resp.headers = {}
        resp.json.return_value = payload
        return resp

    b.client = AsyncMock()
    b.client.get = AsyncMock(side_effect=_get)
    return b


def _long_rows(qty="2", symbol="101W9000"):
    return {"rt_cd": "0", "output1": [
        {"shtn_pdno": symbol, "prdt_name": "KOSPI200 선물", "cblc_qty": qty,
         "sll_buy_dvsn_cd": "02", "pchs_avg_pric": "340.10", "prpr": "341.25",
         "evlu_pfls_amt": "575000"}]}


def _short_rows(qty="3", symbol="101W9000"):
    rows = _long_rows(qty, symbol)
    rows["output1"][0]["sll_buy_dvsn_cd"] = "01"
    return rows


class TestHoldingsRowCarriesQty:
    @pytest.mark.asyncio
    async def test_long_position_row_has_both_names(self):
        """★`qty` 가 줄에 실려 있다★ — 상속본이 대괄호로 읽는 이름이다."""
        rows = await _broker(_long_rows()).get_holdings()
        assert len(rows) == 1
        assert rows[0]["qty"] == 2.0
        # 종전 이름은 한 글자도 안 바뀐다 — 라우트·화면이 이쪽을 읽는다.
        assert rows[0]["quantity"] == 2.0
        assert rows[0]["side"] == "buy"
        assert rows[0]["symbol"] == "101W9000"
        assert rows[0]["code"] == "101W9000"

    @pytest.mark.asyncio
    async def test_short_row_qty_is_absolute_so_the_route_keeps_the_row(self):
        """★숏 줄도 `qty` 가 양수다★ 음수면 `/api/account/holdings` 가 그 줄을 버린다.

        `account.py:562` 는 `qty` 를 **먼저** 읽고 `qty <= 0` 이면 `continue` 다 —
        고객 계좌 화면에서 숏 포지션이 통째로 사라진다. 방향은 `side` 가 말한다.
        """
        rows = await _broker(_short_rows()).get_holdings()
        assert rows[0]["qty"] == 3.0
        assert rows[0]["quantity"] == 3.0
        assert rows[0]["side"] == "sell"
        assert rows[0]["qty"] > 0  # 라우트의 `qty <= 0` 에 걸리지 않는다

    @pytest.mark.asyncio
    async def test_route_reads_the_same_number_as_before(self):
        """★라우트가 읽는 수가 한 자도 안 바뀐다★ `qty` 가 생겨도 `quantity` 와 같다.

        종전에는 `qty` 가 없어 `row.get("qty") or row.get("quantity")` 가
        `quantity` 로 떨어졌다. 두 값이 같으니 그 식의 결과가 같다.
        """
        for rows_payload in (_long_rows(), _short_rows()):
            row = (await _broker(rows_payload).get_holdings())[0]
            before = float(row.get("quantity") or 0)
            after = float(row.get("qty") or row.get("quantity") or 0)
            assert after == before


class TestInheritedGetHoldingQty:
    @pytest.mark.asyncio
    async def test_long_position_is_returned_not_keyerror(self):
        """★여기가 종전에 `KeyError` 로 터진 자리다★ 이제 수량을 돌려준다."""
        assert await _broker(_long_rows()).get_holding_qty("101W9000") == 2.0

    @pytest.mark.asyncio
    async def test_short_position_cannot_corroborate_a_long_entry(self):
        """★숏 3계약이 롱 2계약 진입의 체결 근거가 되지 않는다(§178)★

        `None` = 판단 불가 → 엔진은 주문을 `acked` 로 남기고 당일체결 조회에 맡긴다.
        `0`(미보유 확정)이라 말하면 거짓이다 — 포지션은 실제로 있다.
        """
        assert await _broker(_short_rows()).get_holding_qty("101W9000") is None

    @pytest.mark.asyncio
    async def test_engine_comparison_does_not_confirm_on_a_short(self):
        """엔진이 쓰는 그 가드식(`held is not None and float(held) >= need`)."""
        held = await _broker(_short_rows()).get_holding_qty("101W9000")
        assert not (held is not None and float(held) >= 2.0)

    @pytest.mark.asyncio
    async def test_symbol_not_in_positions_is_zero_confirmed(self):
        """조회 성공 + 그 종목 포지션 없음 = `0`(확정) — `None`(판단 불가) 아니다."""
        assert await _broker(_long_rows(symbol="201W9000")).get_holding_qty("101W9000") == 0

    @pytest.mark.asyncio
    async def test_zero_qty_rows_are_skipped_so_symbol_reads_zero(self):
        """`cblc_qty=0` 인 줄은 종전처럼 버린다 → 미보유 확정 `0`."""
        assert await _broker(_long_rows(qty="0")).get_holding_qty("101W9000") == 0

    @pytest.mark.asyncio
    async def test_leading_zero_symbols_still_match(self):
        """상속본의 `lstrip('0')` 매칭이 그대로 산다."""
        assert await _broker(_long_rows(symbol="0101W9000")).get_holding_qty("101W9000") == 2.0
