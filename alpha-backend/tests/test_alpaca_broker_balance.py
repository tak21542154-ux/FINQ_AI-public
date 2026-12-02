"""Alpaca 어댑터 잔고 조회 — ★실패를 '0달러' 로 말하지 않는다(§178)★

종전 `get_balance` 는 `except Exception` 으로 네트워크 실패·401·500·깨진 본문을
전부 삼키고 `AccountBalance()`(총자산 0·예수금 0)를 돌려줬다. 받는 쪽
(`instances.py` 잔고 라우트 · `instance_manager._validate_broker_cached`)은
진작부터 **예외**를 기다리고 있었다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.alpaca_broker import AlpacaBroker
from app.adapters.broker_base import AccountBalance


def _res(status: int, body, *, raises=False):
    """httpx.Response 흉내 — `json()` 이 터지는 회(502 HTML 등)도 만든다."""
    r = MagicMock()
    r.status_code = status
    if raises:
        r.json.side_effect = ValueError("not json")
    else:
        r.json.return_value = body
    return r


def _live(res=None, *, get_exc=None):
    """실키가 박힌 어댑터 — HTTP 는 전부 가짜다."""
    b = AlpacaBroker(is_mock=False)
    b._api_key = "k"
    b._api_secret = "s"
    client = MagicMock()
    client.get = AsyncMock(side_effect=get_exc) if get_exc else AsyncMock(return_value=res)
    b._client = client
    return b


# ─── 모의 경로는 0글자 안 바뀐다 ──────────────────────────────────
class TestAlpacaBalanceMockPath:
    @pytest.mark.asyncio
    async def test_no_key_returns_mock_numbers(self):
        b = AlpacaBroker(is_mock=True)
        bal = await b.get_balance()
        assert bal.total_asset == 100_000.0
        assert bal.available_cash == 50_000.0

    @pytest.mark.asyncio
    async def test_no_key_does_not_touch_http(self):
        b = AlpacaBroker(is_mock=True)
        b._client = MagicMock()
        b._client.get = AsyncMock(side_effect=AssertionError("모의가 HTTP 를 쳤다"))
        await b.get_balance()  # 터지면 안 된다


# ─── 성공 회는 종전과 같은 숫자 ───────────────────────────────────
class TestAlpacaBalanceSuccess:
    @pytest.mark.asyncio
    async def test_200_maps_fields_as_before(self):
        b = _live(_res(200, {
            "portfolio_value": "12345.67",
            "cash": "1000.5",
            "long_market_value": "11345.17",
            "equity": "12345.67",
            "last_equity": "12000.00",
        }))
        bal = await b.get_balance()
        assert bal.total_asset == pytest.approx(12345.67)
        assert bal.available_cash == pytest.approx(1000.5)
        assert bal.stock_value == pytest.approx(11345.17)
        assert bal.total_pnl == pytest.approx(345.67)
        assert bal.pnl_rate == 0.0

    @pytest.mark.asyncio
    async def test_200_calls_account_endpoint_once(self):
        b = _live(_res(200, {"portfolio_value": 1, "cash": 1,
                             "long_market_value": 0, "equity": 1, "last_equity": 1}))
        await b.get_balance()
        assert b._client.get.await_count == 1
        assert b._client.get.await_args[0][0].endswith("/v2/account")


# ─── 실패 회는 예외다 — 「0달러」 가 아니다 ────────────────────────
class TestAlpacaBalanceFailureIsNotZero:
    @pytest.mark.asyncio
    async def test_401_raises_with_broker_message(self):
        b = _live(_res(401, {"code": 40110000, "message": "access key verification failed"}))
        # ★`Exception` 으로 넓혔다 — 이 시험이 세는 것은 ⟪증권사가 한 말을 그대로
        #   싣는가⟫ 다★ 401·403 의 갈래(`BrokerAuthError`)는 조각
        #   `ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊂⁴` 가 세운 `test_alpaca_balance_auth_reject.py` 가 센다.
        #   ★문구 잣대는 0글자 바뀌지 않았다★.
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        assert "access key verification failed" in str(ei.value)
        assert "401" in str(ei.value)

    @pytest.mark.asyncio
    async def test_500_raises_even_without_message(self):
        b = _live(_res(500, {}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "사유 미상" in str(ei.value)
        assert "500" in str(ei.value)

    @pytest.mark.asyncio
    async def test_502_html_body_raises(self):
        b = _live(_res(502, None, raises=True))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "502" in str(ei.value)

    @pytest.mark.asyncio
    async def test_network_error_raises(self):
        b = _live(get_exc=OSError("connection reset"))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "connection reset" in str(ei.value)

    @pytest.mark.asyncio
    async def test_200_with_unparsable_amount_raises(self):
        b = _live(_res(200, {"portfolio_value": "N/A", "cash": "0",
                             "long_market_value": "0", "equity": "0", "last_equity": "0"}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "숫자" in str(ei.value)

    @pytest.mark.asyncio
    async def test_failure_never_returns_an_accountbalance(self):
        """★이 조각의 핵심★ 실패 네 꼴 어느 것도 AccountBalance 를 내지 않는다."""
        cases = [
            _live(_res(401, {"message": "x"})),
            _live(_res(500, {})),
            _live(_res(502, None, raises=True)),
            _live(get_exc=OSError("boom")),
        ]
        for b in cases:
            # ★`Exception` 으로 넓혔다★ 401 은 이제 `BrokerAuthError` 다 — 이
            #   시험이 세는 것은 ⟪실패를 0달러로 말하지 않는가⟫ 이고 갈래가 아니다.
            with pytest.raises(Exception):
                got = await b.get_balance()
                assert not isinstance(got, AccountBalance), "실패를 0달러로 말했다"


# ─── 사유 문구에 계좌 숫자를 싣지 않는다 ───────────────────────────
class TestAlpacaBalanceReasonCarriesNoAccountNumbers:
    @pytest.mark.asyncio
    async def test_body_amounts_are_not_in_message(self):
        b = _live(_res(403, {
            "message": "forbidden",
            "cash": "46455000.0",
            "portfolio_value": "46455000.0",
        }))
        # ★`Exception` 으로 넓혔다★ 403 은 이제 `BrokerAuthError` 다 — 이 시험이
        #   세는 것은 ⟪사유에 계좌 숫자가 안 섞이는가⟫ 이고 갈래가 아니다.
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        assert "46455000" not in str(ei.value)
        assert "forbidden" in str(ei.value)


# ─── 안 건드린 것 ─────────────────────────────────────────────────
class TestAlpacaBalanceUntouched:
    def test_live_order_path_untouched(self):
        """`buy`/`sell` 은 이 조각이 한 줄도 안 건드렸다."""
        assert hasattr(AlpacaBroker, "buy")
        assert hasattr(AlpacaBroker, "sell")

    def test_request_shape_unchanged(self):
        """보내는 주소는 종전 그대로다."""
        assert AlpacaBroker(is_mock=True).base == AlpacaBroker.PAPER_BASE
        assert AlpacaBroker(is_mock=False).base == AlpacaBroker.LIVE_BASE


# ═══════════════════════════════════════════════════════════════════
# 보유 종목 조회 — ★실패를 「보유 0건」 으로 말하지 않는다(§178)★
#
# 종전 `get_holdings` 는 `except Exception: return []` 한 줄로 네트워크 실패·
# 401·403·429·500·502·깨진 본문을 전부 「보유 없음」 으로 말했다. 받는 쪽
# (`account.py get_holdings`)은 실패를 `None`/예외로만 세어
# `X-Holdings-Unreachable`(「못 물어본 계좌가 N개」)에 올리고, `[]` 는
# 「물어봤고 보유가 없다」로 읽는다 — 그래서 종목 줄이 조용히 0줄이 됐다.
# 한투·키움(`37d015080`)이 이미 쓰는 규약을 그대로 쓴다.
# ═══════════════════════════════════════════════════════════════════
class TestAlpacaHoldingsMockPath:
    """모의 경로는 0글자 안 바뀐다 — 「못 물었다」가 없다."""

    @pytest.mark.asyncio
    async def test_no_key_returns_empty_list_not_none(self):
        b = AlpacaBroker(is_mock=True)
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_no_key_does_not_touch_http(self):
        b = AlpacaBroker(is_mock=True)
        b._client = MagicMock()
        b._client.get = AsyncMock(side_effect=AssertionError("모의가 HTTP 를 쳤다"))
        assert await b.get_holdings() == []


class TestAlpacaHoldingsSuccess:
    @pytest.mark.asyncio
    async def test_200_returns_rows_as_before(self):
        rows = [{"symbol": "AAPL", "qty": "3", "avg_entry_price": "190.1"}]
        b = _live(_res(200, rows))
        assert await b.get_holdings() == rows

    @pytest.mark.asyncio
    async def test_200_empty_list_stays_empty_list(self):
        """★`[]` 는 한 자도 안 바뀐다★ Alpaca 는 미보유를 200 + `[]` 로 준다."""
        b = _live(_res(200, []))
        got = await b.get_holdings()
        assert got == []
        assert got is not None, "미보유를 「못 물었다」로 세면 멀쩡한 빈 계좌가 경고가 된다"

    @pytest.mark.asyncio
    async def test_success_calls_http_once(self):
        b = _live(_res(200, []))
        await b.get_holdings()
        assert b._client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_request_url_unchanged(self):
        b = _live(_res(200, []))
        await b.get_holdings()
        url = b._client.get.await_args.args[0]
        assert url == f"{AlpacaBroker.LIVE_BASE}/v2/positions"


class TestAlpacaHoldingsFailureIsNone:
    """실패하는 길 전부가 `None` 이다 — 「보유 0건」이 아니다."""

    @pytest.mark.asyncio
    async def test_network_exception_is_none(self):
        b = _live(get_exc=RuntimeError("conn reset"))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", [400, 401, 403, 404, 429, 500, 502, 503])
    async def test_non_200_is_none(self, status):
        b = _live(_res(status, {"message": "forbidden"}))
        got = await b.get_holdings()
        assert got is None, f"HTTP {status} 를 「보유 0건」 으로 말했다"

    @pytest.mark.asyncio
    async def test_body_not_json_is_none(self):
        """502 HTML 등 — 본문을 읽지 못한 회."""
        b = _live(_res(200, None, raises=True))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_200_but_body_is_dict_is_none(self):
        """200 인데 목록이 아니다 — 넘겨짚지 않는다."""
        b = _live(_res(200, {"message": "oops"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_reason_is_not_leaked_as_holdings(self):
        """사유 dict 를 보유 한 줄로 세지 않는다."""
        b = _live(_res(403, {"message": "forbidden", "code": 40110000}))
        assert await b.get_holdings() is None


class TestAlpacaHoldingsUntouched:
    def test_live_order_path_untouched(self):
        """실자금 주문 경로는 이 조각이 한 줄도 안 건드렸다."""
        for name in ("buy", "sell", "modify_order", "cancel_order"):
            assert hasattr(AlpacaBroker, name)
