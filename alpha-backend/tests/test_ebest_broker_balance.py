# -*- coding: utf-8 -*-
"""LS증권(이베스트) 잔고 조회가 ★실패를 「0원」 으로 말하지 않는다★

조각 `ebest_broker.get_balance` — 키움(`1600374f5`)·Alpaca(`d7d3a387e`) 에서
닫은 그 거짓말의 ★마지막 어댑터★ 다. 종전 `get_balance` 는 `status_code` 를
한 번도 보지 않고 `res.json()` 을 바로 읽어, 401·500 의 본문이
`data.get("CSPAQ12200OutBlock2", {})` 로 떨어져 총자산·예수금·평가손익이
★모두 0원★ 이 되었다 — 고객은 「살 돈이 없다」로 읽는다.

받는 쪽은 진작부터 예외를 기다렸다 ::
  · `GET /api/instances/{id}/stock-balance`(`instances.py:1976`) →
    `except Exception` 에서 칸을 비우고 `open_orders_error_reason(e)` 로 사유
  · `instance_manager._validate_broker_cached`(`:1625`) → ★예외만을★ 「키가
    죽었다」로 읽는다 → 인스턴스가 「실행중」 이 아니라 error 로 선다
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.ebest_broker import EbestBroker
from app.adapters.broker_base import AccountBalance


def _broker() -> EbestBroker:
    b = EbestBroker()
    b.token = "tok"
    b.account_no = "1234567890"
    b.client = AsyncMock()
    return b


def _res(status, body, json_raises: bool = False):
    r = MagicMock()
    r.status_code = status
    if json_raises:
        r.json.side_effect = ValueError("not json")
    else:
        r.json.return_value = body
    return r


OK_BLOCK = {
    "CSPAQ12200OutBlock2": {
        "TotAmt": 10000000, "MnyOrdAbleAmt": 5000000,
        "BalEvalAmt": 5000000, "EvalPnlAmt": 200000, "EvalPnlRt": 4.0,
    }
}


class TestEbestBalanceHonestFailure:
    """★실패를 숫자로 위장하지 않는다(§178)★"""

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", [400, 401, 403, 429, 500, 502, 503])
    async def test_non_200_raises_instead_of_zero(self, status):
        """★이 시험이 세는 것은 ⟪0원으로 위장하지 않는가⟫ 다 — 갈래가 아니다★

        401·403 은 2026-10-14 부터 `BrokerAuthError`(≠`RuntimeError`)로 오른다
        (`test_ebest_balance_auth_reject.py` 가 그 갈래를 센다). 그래서 여기는
        `Exception` 으로 넓혔고 ★문구 잣대는 0글자 바뀌지 않았다★.
        """
        b = _broker()
        b.client.post = AsyncMock(
            return_value=_res(status, {"rsp_msg": "유효하지 않은 토큰입니다"}))
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        msg = str(ei.value)
        assert "유효하지 않은 토큰입니다" in msg
        assert str(status) in msg

    @pytest.mark.asyncio
    async def test_non_200_without_reason_says_so(self):
        """사유 칸이 없으면 ★「사유 미상」 + HTTP 상태★ — 지어내지 않는다."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(500, {}))
        with pytest.raises(RuntimeError, match="사유 미상"):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_non_200_html_body_still_raises(self):
        """502 HTML 처럼 ★JSON 이 아닌 본문★ 도 0원이 되지 않는다."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(502, None, json_raises=True))
        with pytest.raises(RuntimeError, match="HTTP 502"):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_body_is_not_a_dict(self):
        """본문이 리스트·문자열인 회도 0원으로 흐르지 않는다."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, ["nope"]))
        with pytest.raises(RuntimeError, match="CSPAQ12200OutBlock2"):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_200_without_summary_block_raises(self):
        """★200 인데 요약 블록이 없는 답★ — 거절 본문의 꼴이다."""
        b = _broker()
        b.client.post = AsyncMock(
            return_value=_res(200, {"rsp_msg": "계좌번호 오류"}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "계좌번호 오류" in str(ei.value)

    @pytest.mark.asyncio
    async def test_200_empty_summary_block_raises(self):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, {"CSPAQ12200OutBlock2": {}}))
        with pytest.raises(RuntimeError, match="CSPAQ12200OutBlock2"):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_200_non_numeric_amount_raises(self):
        """금액 칸이 숫자가 아니면 ★0 으로 넘겨짚지 않는다★."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, {"CSPAQ12200OutBlock2": {"TotAmt": "一億", "MnyOrdAbleAmt": 1}}))
        with pytest.raises(RuntimeError, match="숫자로 읽지 못했습니다"):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_reason_does_not_carry_the_body(self):
        """★사유에 본문을 싣지 않는다★ 잔고 응답에는 계좌 숫자가 있고,
        사유는 라우트를 거쳐 고객 화면에 그대로 적힌다."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(401, {
            "rsp_msg": "권한 없음",
            "CSPAQ12200OutBlock2": {"TotAmt": 464550000},
        }))
        # 401 은 `BrokerAuthError` 로 오른다(2026-10-14) — 이 시험이 세는 것은
        # ⟪사유에 계좌 숫자가 실리지 않는가⟫ 이고 그 잣대는 한 글자도 안 바뀌었다.
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        assert "464550000" not in str(ei.value)


class TestEbestBalanceStillWorks:
    """★정상 조회의 숫자는 한 자도 바뀌지 않는다★"""

    @pytest.mark.asyncio
    async def test_success_numbers_unchanged(self):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, OK_BLOCK))
        bal = await b.get_balance()
        assert isinstance(bal, AccountBalance)
        assert bal.total_asset == 10000000
        assert bal.available_cash == 5000000
        assert bal.stock_value == 5000000
        assert bal.total_pnl == 200000
        assert bal.pnl_rate == 4.0

    @pytest.mark.asyncio
    async def test_success_calls_http_once(self):
        """★보내는 요청은 1회·0글자 바뀜★ 주소·tr_cd·body 그대로."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, OK_BLOCK))
        await b.get_balance()
        assert b.client.post.await_count == 1
        args, kwargs = b.client.post.await_args
        assert args[0].endswith("/stock/accno")
        assert kwargs["headers"]["tr_cd"] == "CSPAQ12200"
        assert kwargs["json"] == {
            "CSPAQ12200InBlock1": {
                "RecCnt": 1, "AcntNo": "1234567890", "Pwd": "", "BalCreTp": "0",
            }
        }

    @pytest.mark.asyncio
    async def test_missing_amount_fields_are_zero_not_failure(self):
        """블록이 있고 칸만 비었으면 ★조회는 성공★ 이다 — 0 이 맞는 답이다."""
        b = _broker()
        b.client.post = AsyncMock(
            return_value=_res(200, {"CSPAQ12200OutBlock2": {"TotAmt": 0}}))
        bal = await b.get_balance()
        assert bal.total_asset == 0.0
        assert bal.available_cash == 0.0

    @pytest.mark.asyncio
    async def test_string_numbers_are_read(self):
        """LS 는 금액을 문자열로 싣기도 한다 — 종전처럼 읽는다."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, {
            "CSPAQ12200OutBlock2": {
                "TotAmt": "464550000", "MnyOrdAbleAmt": "464550000",
                "BalEvalAmt": "0", "EvalPnlAmt": "0", "EvalPnlRt": "0",
            }
        }))
        bal = await b.get_balance()
        assert bal.total_asset == 464550000.0
        assert bal.available_cash == 464550000.0


class TestEbestOrderPathUntouched:
    """★실자금 주문 경로 0줄★ — 이 조각이 주문을 건드리지 않았음을 다시 센다."""

    @pytest.mark.asyncio
    async def test_buy_reject_still_returns_order_result(self):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, {"CSPAT00601OutBlock2": {}, "rsp_msg": "잔고 부족"}))
        r = await b.buy("005930", 10, 75000.0)
        assert r.success is False
        assert r.message == "잔고 부족"

    @pytest.mark.asyncio
    async def test_cancel_reject_still_returns_order_result(self):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, {"CSPAT00801OutBlock2": {}, "rsp_msg": "이미 체결"}))
        r = await b.cancel_order("EB001")
        assert r.success is False


class TestEbestHoldingsHonestFailure:
    """★LS증권 보유 목록이 실패를 「보유 0건」 으로 말하지 않는다(§178)★

    조각 `ebest_broker.get_holdings` — 키움(`37d015080`)·Alpaca(`e01fa9f08`) 에서
    닫은 그 거짓말의 ★마지막 어댑터★ 다. 종전 `get_holdings` 는 `status_code` 를
    한 번도 보지 않고 `res.json()` 을 바로 읽어
    `data.get("CSPAQ12200OutBlock3", [])` 로 떨어뜨렸다 — 401·500 의 거절 본문에는
    그 바깥이 없으니 ★미보유와 똑같은 `[]`★ 가 됐다.

    받는 쪽은 진작부터 `None` 을 기다렸다 ::
      · `account.py get_holdings` 는 `None`·예외만을 「못 물었다」로 세어
        `X-Holdings-Unreachable` 에 싣는다(`175aad370`) — `[]` 는 그 수에 안 들어간다.
    """

    OK_HOLDING = {
        "IsuNo": "A005930", "IsuNm": "삼성전자", "BalQty": 10,
        "AvrPrc": 70000, "CurPrc": 75000, "EvalPnlAmt": 50000, "EvalPnlRt": 7.14,
    }

    def _ok_body(self, rows):
        return {
            "CSPAQ12200OutBlock2": {"TotAmt": 10000000},
            "CSPAQ12200OutBlock3": rows,
        }

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", [400, 401, 403, 429, 500, 502, 503])
    async def test_non_200_is_none_not_empty_list(self, status):
        """거절은 ★「보유 0건」 이 아니라 「못 물었다」★ 다."""
        b = _broker()
        b.client.post = AsyncMock(
            return_value=_res(status, {"rsp_msg": "유효하지 않은 토큰입니다"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_network_exception_is_none(self):
        b = _broker()
        b.client.post = AsyncMock(side_effect=RuntimeError("timeout"))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_body_not_json_is_none(self):
        """502 HTML 같은 본문 — 종전엔 `res.json()` 이 그대로 터졌다."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, None, json_raises=True))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    @pytest.mark.parametrize("body", [[], "", 0, "보유없음"])
    async def test_body_not_dict_is_none(self, body):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, body))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_200_without_summary_block_is_none(self):
        """★이것이 이 조각의 핵이다★ 200 인데 요약 바깥이 없으면 거절 본문이다.

        같은 TR 의 `get_balance` 가 바로 이 모양을 「0원」 으로 말하지 않고 사유로
        올린다(`189173d69`) — 보유 줄도 같은 한 줄로 가린다.
        """
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, {"rsp_cd": "IGW00121", "rsp_msg": "유효하지 않은 계좌번호입니다"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    @pytest.mark.parametrize("summary", [{}, [], "", None, 0])
    async def test_200_with_unusable_summary_block_is_none(self, summary):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, {
            "CSPAQ12200OutBlock2": summary,
            "CSPAQ12200OutBlock3": [self.OK_HOLDING],
        }))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_rows_not_a_list_is_none(self):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, self._ok_body({"IsuNo": "A005930"})))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_row_not_a_dict_is_none(self):
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, self._ok_body([self.OK_HOLDING, "005930"])))
        assert await b.get_holdings() is None


class TestEbestHoldingsEmptyIsStillEmpty:
    """★`[]` 는 한 자도 안 바뀐다★ 그것은 「물어봤고 보유가 없다」다."""

    @pytest.mark.asyncio
    @pytest.mark.parametrize("rows", [[], None])
    async def test_summary_present_and_no_rows_is_empty_list(self, rows):
        """요약 바깥이 있으면 조회는 성공이다 — 보유 0줄은 ★참★ 이다.

        `...OutBlock3` 칸이 ★아예 없는★ 회(`None`)도 같다 — LS 가 미보유를 빈
        배열로 주는지 칸을 빼는지 ★실응답으로 본 적이 없어★ 둘 다 「보유 없음」
        으로 둔다(모르는 것을 실패로 바꿔 세면 멀쩡한 빈 계좌가 「못 물었다」가
        된다 · §178).
        """
        b = _broker()
        body = {"CSPAQ12200OutBlock2": {"TotAmt": 10000000}}
        if rows is not None:
            body["CSPAQ12200OutBlock3"] = rows
        b.client.post = AsyncMock(return_value=_res(200, body))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_success_rows_are_unchanged(self):
        """성공한 회의 ★줄 내용은 0글자 바뀌지 않는다★ (`A` 떼기 포함)."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(200, {
            "CSPAQ12200OutBlock2": {"TotAmt": 10000000},
            "CSPAQ12200OutBlock3": [{
                "IsuNo": "A005930", "IsuNm": "삼성전자", "BalQty": "10",
                "AvrPrc": "70000", "CurPrc": "75000",
                "EvalPnlAmt": "50000", "EvalPnlRt": "7.14",
            }],
        }))
        rows = await b.get_holdings()
        assert rows == [{
            "code": "005930", "name": "삼성전자", "qty": 10,
            "avg_price": 70000.0, "current_price": 75000.0,
            "pnl": 50000.0, "pnl_rate": 7.14,
        }]

    @pytest.mark.asyncio
    async def test_request_is_byte_identical(self):
        """★보내는 요청은 0글자 바뀐다★ 주소·`tr_cd`·본문 그대로 · 호출 1회."""
        b = _broker()
        b.client.post = AsyncMock(return_value=_res(
            200, {"CSPAQ12200OutBlock2": {"TotAmt": 1}}))
        await b.get_holdings()
        assert b.client.post.await_count == 1
        args, kwargs = b.client.post.await_args
        assert args[0].endswith("/stock/accno")
        assert kwargs["headers"]["tr_cd"] == "CSPAQ12200"
        assert kwargs["headers"]["tr_cont"] == "N"
        assert kwargs["json"] == {
            "CSPAQ12200InBlock1": {
                "RecCnt": 1, "AcntNo": "1234567890", "Pwd": "", "BalCreTp": "0",
            }
        }
