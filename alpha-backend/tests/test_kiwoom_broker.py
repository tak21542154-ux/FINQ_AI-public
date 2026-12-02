"""키움증권 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from app.adapters.kiwoom_broker import KiwoomBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


# ─── 초기화 ────────────────────────────────────────────────
class TestKiwoomInit:
    def test_default_mock_mode(self):
        b = KiwoomBroker()
        assert b.is_mock is False
        assert b.base == BASE_URL

    def test_mock_mode(self):
        b = KiwoomBroker(is_mock=True)
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_initial_state(self):
        b = KiwoomBroker()
        assert b.token == ""
        assert b.app_key == ""
        assert b.app_secret == ""
        assert b.account_no == ""


# ─── 헤더 ────────────────────────────────────────────────
class TestKiwoomHeaders:
    def test_headers_format(self):
        b = KiwoomBroker()
        b.token = "test-token"
        b.app_key = "key"
        b.app_secret = "secret"
        h = b._headers("opw00004")
        assert h["authorization"] == "Bearer test-token"
        assert h["appkey"] == "key"
        assert h["secretkey"] == "secret"
        assert h["tr_cd"] == "opw00004"
        assert "application/json" in h["Content-Type"]


# ─── 연결 ────────────────────────────────────────────────
class TestKiwoomConnect:
    @pytest.mark.asyncio
    async def test_mock_connect_returns_true(self):
        b = KiwoomBroker(is_mock=True)
        result = await b.connect("key", "secret", "12345678")
        assert result is True
        assert b.app_key == "key"
        assert b.account_no == "12345678"

    @pytest.mark.asyncio
    async def test_real_connect_success(self):
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"token": "abc123"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is True
        assert b.token == "abc123"

    @pytest.mark.asyncio
    async def test_real_connect_failure(self):
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is False


# ─── 잔고 ────────────────────────────────────────────────
class TestKiwoomBalance:
    @pytest.mark.asyncio
    async def test_mock_balance(self):
        b = KiwoomBroker(is_mock=True)
        bal = await b.get_balance()
        assert isinstance(bal, AccountBalance)
        assert bal.total_asset == 10_000_000.0
        assert bal.available_cash == 10_000_000.0

    @pytest.mark.asyncio
    async def test_real_balance_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "total_asset": 5000000, "available_cash": 3000000,
            "stock_value": 2000000, "total_pnl": 100000, "pnl_rate": 2.0
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 5000000
        assert bal.available_cash == 3000000

    # ── ★조회 실패를 '0원' 으로 말하지 않는다(§178)★ ──────────────────────
    #   종전 이 자리의 시험은 「HTTP 500 이면 AccountBalance 를 돌려준다」 를
    #   못 박아 **거짓말 자체를 고정**하고 있었다. 한투(`hantu_broker.get_balance`)
    #   와 같은 규약으로 바꾼다 — 실패는 사유를 담은 예외다.
    @pytest.mark.asyncio
    async def test_real_balance_http_error_raises_not_zero(self):
        """HTTP 가 200 이 아니면 예수금 0원이 아니라 **사유**를 올려 보낸다."""
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        mock_resp.json.side_effect = ValueError("not json")
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "키움 잔고 조회 실패" in str(ei.value)
        assert "HTTP 500" in str(ei.value)

    @pytest.mark.asyncio
    async def test_real_balance_http_error_carries_broker_reason(self):
        """증권사가 사유 문구를 주면 그것을 그대로 싣는다(지어내지 않는다).

        ★`RuntimeError` → `Exception` 으로 넓혔다(2026-10-14)★ 이 시험이 세는
        것은 ⟪증권사가 한 말을 그대로 싣는가⟫ 이고, 401 의 ★갈래★ 를 세는 것은
        `test_kiwoom_balance_auth_reject.py` 다 — 401 이 이제
        `BrokerAuthError`(= `BrokerError`, `RuntimeError` 아님)로 올라가
        ★기능과 무관하게★ 깨졌다. 문구 잣대는 0글자 바뀌지 않았다.
        """
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        mock_resp.json.return_value = {"return_msg": "토큰이 만료되었습니다"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        assert "토큰이 만료되었습니다" in str(ei.value)

    @pytest.mark.asyncio
    async def test_real_balance_return_code_error_raises(self):
        """200 인데 return_code 가 0 이 아니면 실패다(공식: 정상 0, 나머지 에러)."""
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "return_code": 3, "return_msg": "조회할 자료가 없습니다",
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "조회할 자료가 없습니다" in str(ei.value)
        assert "return_code=3" in str(ei.value)

    @pytest.mark.asyncio
    async def test_real_balance_return_code_zero_passes(self):
        """return_code 가 0(또는 '0') 이면 종전과 같이 숫자를 그대로 낸다."""
        for ok in (0, "0"):
            b = KiwoomBroker(is_mock=False)
            mock_resp = MagicMock()
            mock_resp.status_code = 200
            mock_resp.json.return_value = {
                "return_code": ok, "total_asset": 7000, "available_cash": 3000,
                "stock_value": 4000, "total_pnl": 10, "pnl_rate": 0.5,
            }
            b.client = AsyncMock()
            b.client.post = AsyncMock(return_value=mock_resp)
            bal = await b.get_balance()
            assert bal.total_asset == 7000
            assert bal.available_cash == 3000

    @pytest.mark.asyncio
    async def test_real_balance_no_return_code_unchanged(self):
        """★칸이 없으면 없다고만 말한다★ return_code 가 아예 없는 응답은
        종전과 0글자 다르지 않게 통과한다(있다고 지어내지 않는다 · §178)."""
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"total_asset": 11, "available_cash": 22}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 11
        assert bal.available_cash == 22
        assert bal.stock_value == 0.0  # 없는 칸은 종전 그대로 0

    @pytest.mark.asyncio
    async def test_real_balance_body_not_dict_still_passes_when_200(self):
        """200 이고 본문이 dict 가 아니면 — 실패로 단정하지 않고 종전처럼
        빈 dict 로 읽는다(여기서 새로 막는 성공 0건)."""
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = ["not", "a", "dict"]
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert isinstance(bal, AccountBalance)
        assert bal.total_asset == 0.0

    @pytest.mark.asyncio
    async def test_mock_balance_untouched_by_the_rule(self):
        """★모의 경로는 0글자 안 바뀐다★ 실패 판정을 한 줄도 지나지 않는다."""
        b = KiwoomBroker(is_mock=True)
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=AssertionError("모의는 HTTP 를 치지 않는다"))
        bal = await b.get_balance()
        assert bal.available_cash == 10_000_000.0


# ─── 보유종목 ────────────────────────────────────────────
class TestKiwoomHoldings:
    @pytest.mark.asyncio
    async def test_mock_holdings(self):
        b = KiwoomBroker(is_mock=True)
        holdings = await b.get_holdings()
        assert len(holdings) == 2
        assert holdings[0]["code"] == "005930"
        assert holdings[1]["name"] == "SK하이닉스"

    @pytest.mark.asyncio
    async def test_real_holdings_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "list": [{"code": "005930", "name": "삼성전자", "qty": 10, "avg_price": 70000, "cur_price": 75000, "pnl": 50000}]
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        holdings = await b.get_holdings()
        assert len(holdings) == 1
        assert holdings[0]["code"] == "005930"

    # ── «못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178) ──────────────────
    @staticmethod
    def _real_broker(resp=None, exc=None):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        b.client = AsyncMock()
        if exc is not None:
            b.client.post = AsyncMock(side_effect=exc)
        else:
            b.client.post = AsyncMock(return_value=resp)
        return b

    @staticmethod
    def _resp(status=200, json_value=None, json_exc=None):
        r = MagicMock()
        r.status_code = status
        if json_exc is not None:
            r.json.side_effect = json_exc
        else:
            r.json.return_value = json_value
        return r

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", [401, 403, 429, 500, 502])
    async def test_http_error_is_none_not_empty_list(self, status):
        """★HTTP 거절은 「보유 0건」 이 아니다★ 종전엔 `[]` 라서 라우트가
        `X-Holdings-Unreachable` 에 세지 않았다 — 폰이 「체결된 종목 없음」 을 단정했다."""
        b = self._real_broker(self._resp(status=status, json_value={}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    @pytest.mark.parametrize("code", [1, "1", 3, "9999", -1])
    async def test_return_code_error_is_none(self, code):
        """★키움은 거절도 HTTP 200 으로 준다★ `return_code` 가 0 이 아니면 못 물은 것이다.
        종전에는 `list` 칸이 없어 `[]` 가 되어 성공한 빈 계좌와 구분이 0이었다."""
        b = self._real_broker(self._resp(json_value={
            "return_code": code, "return_msg": "조회할 수 없습니다",
        }))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    @pytest.mark.parametrize("code", [0, "0"])
    async def test_return_code_ok_passes(self, code):
        """`return_code` 가 0 인 회는 종전과 한 줄도 다르지 않다."""
        b = self._real_broker(self._resp(json_value={
            "return_code": code,
            "list": [{"code": "005930", "name": "삼성전자", "qty": 3,
                      "avg_price": 70000, "cur_price": 75000, "pnl": 15000}],
        }))
        rows = await b.get_holdings()
        assert rows is not None and len(rows) == 1
        assert rows[0]["current_price"] == 75000

    @pytest.mark.asyncio
    async def test_no_return_code_field_is_not_a_failure(self):
        """★칸이 없으면 없다고만 본다(§178)★ `return_code` 를 안 주는 응답을
        실패로 바꿔 세지 않는다 — 기존 성공 시험이 그 꼴이다."""
        b = self._real_broker(self._resp(json_value={"list": []}))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_empty_list_still_means_no_holdings(self):
        """★`[]` 는 한 자도 안 바뀐다★ 「물어봤고 보유가 없다」다."""
        b = self._real_broker(self._resp(json_value={"return_code": 0, "list": []}))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_missing_list_field_still_means_no_holdings(self):
        """`list` 칸이 없는 회는 ★종전과 같이★ 빈 목록이다 — 키움이 미보유를 어떤
        꼴로 주는지 실응답으로 본 적이 없어, 모르는 것을 실패로 바꾸지 않는다(§178)."""
        b = self._real_broker(self._resp(json_value={"return_code": 0}))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_non_json_body_is_none(self):
        """502 HTML 처럼 본문이 JSON 이 아닌 회도 「못 물었다」다."""
        b = self._real_broker(self._resp(json_exc=ValueError("not json")))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_non_dict_body_is_none(self):
        b = self._real_broker(self._resp(json_value=["unexpected"]))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_non_list_rows_is_none(self):
        b = self._real_broker(self._resp(json_value={"return_code": 0, "list": {"a": 1}}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_network_exception_is_none(self):
        """네트워크·타임아웃도 「보유 0건」 이 아니다."""
        b = self._real_broker(exc=RuntimeError("connection reset"))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_mock_holdings_untouched_by_the_rule(self):
        """★모의 경로는 0글자 안 바뀐다★ 실패 판정을 한 줄도 지나지 않는다."""
        b = KiwoomBroker(is_mock=True)
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=AssertionError("모의는 HTTP 를 치지 않는다"))
        rows = await b.get_holdings()
        assert rows is not None and len(rows) == 2

    @pytest.mark.asyncio
    async def test_request_is_unchanged(self):
        """★보내는 요청은 0글자 안 바뀐다★ 주소·tr_cd·본문 그대로 · 호출 ★1회★."""
        resp = self._resp(json_value={"return_code": 0, "list": []})
        b = self._real_broker(resp)
        await b.get_holdings()
        assert b.client.post.await_count == 1
        args, kwargs = b.client.post.await_args
        assert args[0].endswith("/api/dostk/acnt")
        assert kwargs["headers"]["tr_cd"] == "opw11004"
        assert kwargs["json"] == {}


# ─── 매수 ────────────────────────────────────────────────
class TestKiwoomBuy:
    @pytest.mark.asyncio
    async def test_mock_buy(self):
        b = KiwoomBroker(is_mock=True)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.filled_qty == 10
        assert result.order_no.startswith("MOCK-")

    @pytest.mark.asyncio
    async def test_real_buy_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"order_no": "ORD001", "filled_qty": 10, "filled_price": 75000}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "ORD001"

    @pytest.mark.asyncio
    async def test_real_buy_failure(self):
        b = KiwoomBroker(is_mock=False)
        mock_resp = MagicMock()
        mock_resp.status_code = 400
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False


# ─── 매도 ────────────────────────────────────────────────
class TestKiwoomSell:
    @pytest.mark.asyncio
    async def test_real_sell_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"order_no": "ORD002", "filled_qty": 5, "filled_price": 76000}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True


# ─── 정정/취소 ───────────────────────────────────────────
class TestKiwoomModifyCancel:
    @pytest.mark.asyncio
    async def test_mock_modify(self):
        b = KiwoomBroker(is_mock=True)
        result = await b.modify_order("ORD001", 5, 76000.0)
        assert result.success is True
        assert result.order_no == "ORD001"

    @pytest.mark.asyncio
    async def test_mock_cancel(self):
        b = KiwoomBroker(is_mock=True)
        result = await b.cancel_order("ORD001")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_real_cancel_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"filled_qty": 0, "filled_price": 0}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("ORD001")
        assert result.success is True


# ─── 시세/호가 ───────────────────────────────────────────
class TestKiwoomQuote:
    @pytest.mark.asyncio
    async def test_mock_orderbook(self):
        b = KiwoomBroker(is_mock=True)
        ob = await b.get_orderbook("005930")
        assert ob["code"] == "005930"
        assert len(ob["asks"]) == 2
        assert len(ob["bids"]) == 2

    @pytest.mark.asyncio
    async def test_real_quote_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "stk_nm": "삼성전자", "cur_pr": 75000, "pred_pre": 1000,
            "flu_rt": 1.35, "trde_qty": 5000000, "opn_pr": 74000,
            "hgh_pr": 76000, "low_pr": 73500
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert isinstance(q, StockQuote)
        assert q.code == "005930"

    @pytest.mark.asyncio
    async def test_real_orderbook_success(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "ask1": 75100, "ask1_qty": 1000, "ask2": 75200, "ask2_qty": 2000,
            "bid1": 75000, "bid1_qty": 1500, "bid2": 74900, "bid2_qty": 2500,
        }
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert ob["code"] == "005930"
        assert len(ob["asks"]) >= 2


# ─── disconnect ──────────────────────────────────────────
class TestKiwoomDisconnect:
    @pytest.mark.asyncio
    async def test_mock_disconnect(self):
        b = KiwoomBroker(is_mock=True)
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()  # should not raise

    @pytest.mark.asyncio
    async def test_real_disconnect(self):
        b = KiwoomBroker(is_mock=False)
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_called_once()
