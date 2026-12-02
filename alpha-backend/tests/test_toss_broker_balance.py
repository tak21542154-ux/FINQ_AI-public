"""토스증권 어댑터 — 잔고 조회가 «못 물었다» 를 «0원» 으로 말하지 않는다(§178).

종전 `get_balance` 는 `res.json()` 을 ★`status_code` 를 보지 않고★ 읽어
`data.get("data", {})` 로 떨어뜨렸다. 토스 거절 본문(401/403)에는 `data` 가 아예
없으니 ★총자산·예수금·주식평가·평가손익이 모두 0원★ 이 되었고, 고객은 그것을
「살 돈이 없다」로 읽었다. 한투가 2026-08-24 에 고친 그 거짓말이고(예수금
4억 6,455만원 계좌가 「0원」으로 보고된 실측) · 키움 `1600374f5` · LS `189173d69` ·
Alpaca `d7d3a387e` · DB `ce4a5a165` 가 닫은 자리다 — ★토스가 마지막이다★.

여기서 못 박는 것 ::
  · 실패하는 길은 ★전부 `RuntimeError`★ (받는 쪽이 예외만을 「못 물었다」로 센다)
  · 사유에 ★증권사가 준 문구와 HTTP 상태만★ 싣는다 — 본문(계좌 숫자)은 0글자
  · 200 + `data` 블록이 ★있고 비었으면★ ★0원 그대로★ (그 회의 0 은 참이다)
  · 성공 회의 숫자·칸 이름은 ★종전과 0글자★
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.toss_broker import TossBroker


def _broker() -> TossBroker:
    b = TossBroker()
    b.token = "tok"
    b.app_key = "key"
    b.account_no = "12345678"
    return b


def _resp(status: int = 200, body=None, raise_json: bool = False):
    r = MagicMock()
    r.status_code = status
    if raise_json:
        r.json.side_effect = ValueError("not json")
    else:
        r.json.return_value = body
    return r


def _wire(b: TossBroker, resp) -> None:
    b.client = AsyncMock()
    b.client.get = AsyncMock(return_value=resp)


OUT = {
    "totalAsset": 10000000, "availableCash": 5000000,
    "stockValue": 5000000, "totalPnl": 200000, "pnlRate": 4.0,
}


class TestTossBalanceSuccess:
    """성공 회는 종전과 한 글자도 같다."""

    @pytest.mark.asyncio
    async def test_numbers_unchanged(self):
        b = _broker()
        _wire(b, _resp(200, {"data": OUT}))
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.available_cash == 5000000
        assert bal.stock_value == 5000000
        assert bal.total_pnl == 200000
        assert bal.pnl_rate == 4.0

    @pytest.mark.asyncio
    async def test_string_amounts_still_read(self):
        """칸이 문자열 숫자인 회도 종전처럼 읽는다."""
        b = _broker()
        _wire(b, _resp(200, {"data": {"totalAsset": "123456", "availableCash": "1"}}))
        bal = await b.get_balance()
        assert bal.total_asset == 123456.0
        assert bal.available_cash == 1.0

    @pytest.mark.asyncio
    async def test_empty_block_is_true_zero(self):
        """★200 + `data` 가 있고 비었으면 0 은 참이다★ — 한 자도 안 바뀐다."""
        b = _broker()
        _wire(b, _resp(200, {"data": {}}))
        bal = await b.get_balance()
        assert bal.total_asset == 0
        assert bal.available_cash == 0
        assert bal.stock_value == 0
        assert bal.total_pnl == 0
        assert bal.pnl_rate == 0

    @pytest.mark.asyncio
    async def test_none_amounts_are_zero(self):
        """칸이 `None` 인 회도 종전처럼 0 이다(`or 0` 그대로)."""
        b = _broker()
        _wire(b, _resp(200, {"data": {"totalAsset": None, "pnlRate": None}}))
        bal = await b.get_balance()
        assert bal.total_asset == 0
        assert bal.pnl_rate == 0

    @pytest.mark.asyncio
    async def test_request_unchanged(self):
        """★보내는 요청은 0글자 바뀌지 않았다★ — 주소·헤더 그대로 · 호출 1회."""
        b = _broker()
        _wire(b, _resp(200, {"data": OUT}))
        await b.get_balance()
        assert b.client.get.await_count == 1
        args, kwargs = b.client.get.await_args
        assert args[0].endswith("/api/v1/accounts/12345678/balance")
        assert kwargs["headers"]["Authorization"] == "Bearer tok"
        assert kwargs["headers"]["appKey"] == "key"


class TestTossBalanceFailureRaises:
    """실패하는 길은 전부 예외다 — 「0원」 이 아니다."""

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", [401, 403, 429, 500, 502])
    async def test_non_200_raises(self, status):
        b = _broker()
        _wire(b, _resp(status, {"message": "유효하지 않은 토큰입니다"}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "토스증권 잔고 조회 실패" in str(ei.value)
        assert "유효하지 않은 토큰입니다" in str(ei.value)
        assert str(status) in str(ei.value)

    @pytest.mark.asyncio
    async def test_sandbox_403_path_not_supported(self):
        """`/sandbox` 경로의 실측된 거절 — 모의 계좌가 「0원」 으로 서던 자리다."""
        b = _broker()
        _wire(b, _resp(403, {"message": "요청한 API 경로를 지원하지 않습니다"}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "요청한 API 경로를 지원하지 않습니다" in str(ei.value)

    @pytest.mark.asyncio
    async def test_non_200_without_message_falls_back_to_code(self):
        b = _broker()
        _wire(b, _resp(401, {"code": "UNAUTHORIZED"}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "UNAUTHORIZED" in str(ei.value)

    @pytest.mark.asyncio
    async def test_non_200_without_any_reason(self):
        b = _broker()
        _wire(b, _resp(500, {}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "사유 미상" in str(ei.value)
        assert "500" in str(ei.value)

    @pytest.mark.asyncio
    async def test_body_not_json_raises(self):
        """502 HTML 처럼 본문이 JSON 이 아닌 회."""
        b = _broker()
        _wire(b, _resp(502, None, raise_json=True))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "502" in str(ei.value)

    @pytest.mark.asyncio
    async def test_200_but_body_not_json_raises(self):
        b = _broker()
        _wire(b, _resp(200, None, raise_json=True))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "data 블록이 없습니다" in str(ei.value)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("body", [[], "ok", 0, None])
    async def test_200_body_not_dict_raises(self, body):
        b = _broker()
        _wire(b, _resp(200, body))
        with pytest.raises(RuntimeError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_200_without_data_block_raises(self):
        """★거절 본문에는 `data` 가 없다★ — 그 회가 「0원」 이 되던 자리다."""
        b = _broker()
        _wire(b, _resp(200, {"message": "계좌번호를 확인해주세요"}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "data 블록이 없습니다" in str(ei.value)
        assert "계좌번호를 확인해주세요" in str(ei.value)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("block", [None, [], "", 0])
    async def test_200_data_block_not_object_raises(self, block):
        b = _broker()
        _wire(b, _resp(200, {"data": block}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "토스증권 잔고 조회 실패" in str(ei.value)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("bad", ["N/A", "1,000", "70,000원", {"a": 1}, [1]])
    async def test_amount_not_number_raises(self, bad):
        """★0 으로 넘겨짚지 않는다★ 금액 칸을 숫자로 못 읽으면 사유를 올린다."""
        b = _broker()
        _wire(b, _resp(200, {"data": dict(OUT, totalAsset=bad)}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "숫자로 읽지 못했습니다" in str(ei.value)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("falsy", ["", {}, [], 0, False])
    async def test_falsy_amount_still_zero_unchanged(self, falsy):
        """★`or 0` 은 한 줄도 안 바뀌었다★ — 빈 칸은 종전처럼 0 이다(§178).

        이것은 ⟪200 + `data` 블록⟫ 안의 빈 칸이라 ★조회는 성공한 회★ 다. 여기서
        예외를 올리면 종전에 멀쩡히 0 을 받던 계좌가 새로 실패하게 된다 — 이 조각은
        ⟪거절 본문을 0원으로 말하던 것⟫ 만 고친다.
        """
        b = _broker()
        _wire(b, _resp(200, {"data": dict(OUT, totalAsset=falsy)}))
        bal = await b.get_balance()
        assert bal.total_asset == 0
        assert bal.available_cash == 5000000

    @pytest.mark.asyncio
    async def test_network_error_propagates(self):
        """네트워크·타임아웃도 받는 쪽으로 올려 보낸다(종전대로)."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=TimeoutError("timeout"))
        with pytest.raises(TimeoutError):
            await b.get_balance()


class TestTossBalanceReasonCarriesNoBody:
    """★사유에 계좌 숫자를 싣지 않는다★ — 그 문장은 고객 화면에 그대로 적힌다."""

    @pytest.mark.asyncio
    async def test_account_numbers_not_in_reason(self):
        b = _broker()
        _wire(b, _resp(401, {
            "message": "유효하지 않은 토큰입니다",
            "data": None,
            "accountNo": "12345678",
            "totalAsset": 464550000,
        }))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        msg = str(ei.value)
        assert "464550000" not in msg
        assert "12345678" not in msg


class TestTossBalanceUntouched:
    """이 조각이 안 건드린 것."""

    @pytest.mark.asyncio
    async def test_holdings_still_returns_none_on_failure(self):
        """옆줄 `get_holdings` 의 `None` 규약은 0줄 바뀌지 않았다."""
        b = _broker()
        _wire(b, _resp(401, {"message": "no"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_holdings_empty_block_still_empty_list(self):
        b = _broker()
        _wire(b, _resp(200, {"data": []}))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_buy_path_unchanged(self):
        """★실자금 주문 경로 0줄★ — 주문 판정은 종전 그대로다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=_resp(200, {
            "code": "0", "data": {"orderId": "A1"},
        }))
        r = await b.buy("005930", 1, 70000)
        assert r.success is True
        assert r.order_no == "A1"

    @pytest.mark.asyncio
    async def test_sell_path_unchanged(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=_resp(400, {"message": "주문 거부"}))
        r = await b.sell("005930", 1, 70000)
        assert r.success is False
        assert r.message == "주문 거부"
