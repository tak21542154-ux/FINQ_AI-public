"""DB금융투자증권 어댑터 단위 테스트 — Mock HTTP 완전 격리
커버리지:
  - 초기화/상수 (3개)
  - 헤더/TR_ID (4개)
  - 연결/연결해제/토큰캐시 (5개)
  - 잔고 (4개)
  - 보유종목 (3개)
  - 매수/매도/시장가/주문거부 (10개)
  - 주문취소/정정 (4개)
  - 현재가/호가 (5개)
  - 계좌번호 파싱 (2개)
  - 통합 (2개)

총 42개
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from app.adapters.db_broker import DBBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


# ═══════════════════════════════════════════════════════════════
# 1. 초기화 / 상수
# ═══════════════════════════════════════════════════════════════

class TestDBInit:
    def test_default_mock_mode(self):
        b = DBBroker()
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_real_mode(self):
        b = DBBroker(is_mock=False)
        assert b.is_mock is False
        assert b.base == BASE_URL

    def test_initial_state(self):
        b = DBBroker()
        assert b.token == ""
        assert b.app_key == ""
        assert b.app_secret == ""
        assert b.account_no == ""


# ═══════════════════════════════════════════════════════════════
# 2. 헤더 / TR_ID
# ═══════════════════════════════════════════════════════════════

class TestDBHeaders:
    def test_headers_format(self):
        b = DBBroker()
        b.token = "test-token"
        b.app_key = "ak"
        b.app_secret = "as"
        h = b._headers("VTTS3320R")
        assert h["authorization"] == "Bearer test-token"
        assert h["appkey"] == "ak"
        assert h["appsecret"] == "as"
        assert h["tr_id"] == "VTTS3320R"
        assert "Content-Type" in h

    def test_tr_id_passed_correctly(self):
        b = DBBroker()
        b.token = "tok"
        b.app_key = "k"
        b.app_secret = "s"
        h_mock = b._headers("VTTS3320R")
        h_real = b._headers("TTTC3320R")
        assert h_mock["tr_id"] == "VTTS3320R"
        assert h_real["tr_id"] == "TTTC3320R"

    def test_balance_tr_id_mock(self):
        """모의투자 잔고 TR_ID"""
        b = DBBroker(is_mock=True)
        h = b._headers("VTTS3320R" if b.is_mock else "TTTC3320R")
        assert h["tr_id"] == "VTTS3320R"

    def test_balance_tr_id_real(self):
        """실전투자 잔고 TR_ID"""
        b = DBBroker(is_mock=False)
        h = b._headers("VTTS3320R" if b.is_mock else "TTTC3320R")
        assert h["tr_id"] == "TTTC3320R"


# ═══════════════════════════════════════════════════════════════
# 3. 연결 / 연결해제 / 토큰캐시
# ═══════════════════════════════════════════════════════════════

class TestDBConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = DBBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "db-tok-abc"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "1234567801")
        assert result is True
        assert b.token == "db-tok-abc"

    @pytest.mark.asyncio
    async def test_connect_stores_credentials(self):
        b = DBBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        await b.connect("MY_KEY", "MY_SECRET", "1234567801")
        assert b.app_key == "MY_KEY"
        assert b.app_secret == "MY_SECRET"
        assert b.account_no == "1234567801"

    @pytest.mark.asyncio
    async def test_connect_failure_5xx(self):
        b = DBBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        mock_resp.json.return_value = {}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("k", "s", "1234567801")
        assert result is False
        assert b.token == ""

    @pytest.mark.asyncio
    async def test_connect_failure_401(self):
        b = DBBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        mock_resp.json.return_value = {"error": "unauthorized"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("k", "s", "1234567801")
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect(self):
        b = DBBroker()
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_called_once()


# ═══════════════════════════════════════════════════════════════
# 4. 잔고 조회
# ═══════════════════════════════════════════════════════════════

class TestDBBalance:
    @pytest.mark.asyncio
    async def test_balance_full(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        # ★`status_code`·`rt_cd` 를 함께 싣는다(§178)★ 종전 이 시험은 둘 다 없이
        #   통과해 「잔고는 HTTP 상태도 rt_cd 도 보지 않는다」 를 못 박고 있었다 —
        #   그 길이 거절 본문을 「0원」 으로 말하던 길이다(키움·LS 때와 같은 자리).
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output2": [{
                "tot_evlu_amt": "10000000",
                "dnca_tot_amt": "5000000",
                "scts_evlu_amt": "5000000",
                "evlu_pfls_smtl_amt": "200000",
            }]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.available_cash == 5000000
        assert bal.stock_value == 5000000
        assert bal.total_pnl == 200000

    @pytest.mark.asyncio
    async def test_balance_empty_output2_list_raises(self):
        """★요약 블록이 비어 있는 답은 「0원」 이 아니다(§178)★

        종전 이 시험은 `assert bal.total_asset == 0` 으로 ★거짓말을 못 박고★
        있었다 — 거절 본문의 꼴이 바로 이것이고, 그 0 원이 고객 화면에 사실처럼
        적혔다. 규약과 함께 고쳤다(키움 `1600374f5`·LS `189173d69` 와 같은 자리).
        """
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"rt_cd": "0", "output2": []}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "output2" in str(ei.value)

    @pytest.mark.asyncio
    async def test_balance_no_output2_raises(self):
        """★`output2` 가 아예 없는 답도 「0원」 이 아니다(§178)★ 종전엔 0 원이었다."""
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_balance_negative_pnl(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output2": [{
                "tot_evlu_amt": "8000000",
                "dnca_tot_amt": "3000000",
                "scts_evlu_amt": "5000000",
                "evlu_pfls_smtl_amt": "-200000",
            }]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_pnl == -200000


# ═══════════════════════════════════════════════════════════════
# 5. 보유종목 조회
# ═══════════════════════════════════════════════════════════════

class TestDBHoldings:
    @pytest.mark.asyncio
    async def test_holdings_single(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        # ★`status_code`·`rt_cd` 를 함께 싣는다(§178)★ 종전 이 시험은 둘 다 없이
        #   통과했는데, 그 길이 바로 ⟪거절 본문을 「보유 0건」 으로 말하던 길⟫ 이다.
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output1": [{
                "pdno": "005930", "prdt_name": "삼성전자",
                "hldg_qty": "10", "pchs_avg_pric": "70000",
                "prpr": "75000", "evlu_pfls_amt": "50000", "evlu_pfls_rt": "7.14"
            }]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert len(h) == 1
        assert h[0]["code"] == "005930"
        assert h[0]["name"] == "삼성전자"
        assert h[0]["qty"] == 10

    @pytest.mark.asyncio
    async def test_holdings_multiple(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output1": [
                {"pdno": "005930", "prdt_name": "삼성전자", "hldg_qty": "10",
                 "pchs_avg_pric": "70000", "prpr": "75000", "evlu_pfls_amt": "50000", "evlu_pfls_rt": "7.14"},
                {"pdno": "000660", "prdt_name": "SK하이닉스", "hldg_qty": "5",
                 "pchs_avg_pric": "160000", "prpr": "170000", "evlu_pfls_amt": "50000", "evlu_pfls_rt": "6.25"},
            ]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert len(h) == 2
        assert h[1]["code"] == "000660"

    @pytest.mark.asyncio
    async def test_holdings_empty(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        # 「물어봤고(rt_cd=0) 보유가 0줄」 — 이 회만 `[]` 다(§178).
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"rt_cd": "0", "output1": []}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert h == []


# ═══════════════════════════════════════════════════════════════
# 6. 매수 / 매도 / 시장가 / 주문거부
# ═══════════════════════════════════════════════════════════════

class TestDBBuy:
    @pytest.mark.asyncio
    async def test_buy_success(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "DB-BUY-001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "DB-BUY-001"
        assert result.filled_qty == 10
        assert result.filled_price == 75000.0

    @pytest.mark.asyncio
    async def test_buy_failure_insufficient_balance(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "주문가능금액 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False
        assert "부족" in result.message

    @pytest.mark.asyncio
    async def test_buy_market_order(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "DB-MKT-001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 5, 0.0, order_type="시장가")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_buy_tr_id_mock(self):
        """모의투자 매수 TR_ID = VTTS0802U"""
        b = DBBroker(is_mock=True)
        b.token = "tok"
        b.account_no = "1234567801"
        captured = {}

        async def capture_post(url, **kwargs):
            captured["headers"] = kwargs.get("headers", {})
            m = MagicMock()
            m.json.return_value = {"rt_cd": "0", "output": {"ODNO": "X"}}
            return m

        b.client = AsyncMock()
        b.client.post = capture_post
        await b.buy("005930", 1, 75000.0)
        assert captured["headers"].get("tr_id") == "VTTS0802U"

    @pytest.mark.asyncio
    async def test_buy_tr_id_real(self):
        """실전투자 매수 TR_ID = TTTC0802U"""
        b = DBBroker(is_mock=False)
        b.token = "tok"
        b.account_no = "1234567801"
        captured = {}

        async def capture_post(url, **kwargs):
            captured["headers"] = kwargs.get("headers", {})
            m = MagicMock()
            m.json.return_value = {"rt_cd": "0", "output": {"ODNO": "X"}}
            return m

        b.client = AsyncMock()
        b.client.post = capture_post
        await b.buy("005930", 1, 75000.0)
        assert captured["headers"].get("tr_id") == "TTTC0802U"


class TestDBSell:
    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "DB-SELL-001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True
        assert result.order_no == "DB-SELL-001"

    @pytest.mark.asyncio
    async def test_sell_failure(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "보유수량 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 100, 76000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_market_order(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "DB-MKT-002"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.sell("005930", 3, 0.0, order_type="시장가")
        assert result.success is True

    @pytest.mark.asyncio
    async def test_sell_tr_id_mock(self):
        """모의투자 매도 TR_ID = VTTS0801U"""
        b = DBBroker(is_mock=True)
        b.token = "tok"
        b.account_no = "1234567801"
        captured = {}

        async def capture_post(url, **kwargs):
            captured["headers"] = kwargs.get("headers", {})
            m = MagicMock()
            m.json.return_value = {"rt_cd": "0", "output": {"ODNO": "X"}}
            return m

        b.client = AsyncMock()
        b.client.post = capture_post
        await b.sell("005930", 1, 75000.0)
        assert captured["headers"].get("tr_id") == "VTTS0801U"

    @pytest.mark.asyncio
    async def test_sell_tr_id_real(self):
        """실전투자 매도 TR_ID = TTTC0801U"""
        b = DBBroker(is_mock=False)
        b.token = "tok"
        b.account_no = "1234567801"
        captured = {}

        async def capture_post(url, **kwargs):
            captured["headers"] = kwargs.get("headers", {})
            m = MagicMock()
            m.json.return_value = {"rt_cd": "0", "output": {"ODNO": "X"}}
            return m

        b.client = AsyncMock()
        b.client.post = capture_post
        await b.sell("005930", 1, 75000.0)
        assert captured["headers"].get("tr_id") == "TTTC0801U"


# ═══════════════════════════════════════════════════════════════
# 7. 주문 취소 / 정정
# ═══════════════════════════════════════════════════════════════

class TestDBCancelModify:
    @pytest.mark.asyncio
    async def test_cancel_success(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "DB-ORD-001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("DB-ORD-001")
        assert result.success is True
        assert result.order_no == "DB-ORD-001"
        # 정정취소 엔드포인트로 취소(02) TR 이 실제 호출됐는지 검증
        assert "order-rvsecncl" in b.client.post.call_args[0][0]
        assert b.client.post.call_args.kwargs["json"]["RVSE_CNCL_DVSN_CD"] == "02"

    @pytest.mark.asyncio
    async def test_cancel_rejected(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "취소 불가 (이미 체결)"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("ORD-XYZ")
        assert result.success is False  # 거부 시 정직하게 실패

    @pytest.mark.asyncio
    async def test_modify_success(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "DB-ORD-002"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("DB-ORD-002", 5, 76000.0)
        assert result.success is True
        assert result.order_no == "DB-ORD-002"
        assert b.client.post.call_args.kwargs["json"]["RVSE_CNCL_DVSN_CD"] == "01"

    @pytest.mark.asyncio
    async def test_modify_rejected(self):
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "정정 불가"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("ORD-ABC", 3, 77000.0)
        assert result.success is False


# ═══════════════════════════════════════════════════════════════
# 8. 현재가 / 호가
# ═══════════════════════════════════════════════════════════════

class TestDBQuote:
    @pytest.mark.asyncio
    async def test_quote_full_data(self):
        b = DBBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output": {
                "hts_kor_isnm": "삼성전자",
                "stck_prpr": "75000",
                "prdy_vrss": "1000",
                "prdy_ctrt": "1.35",
                "acml_vol": "5000000",
                "stck_oprc": "74000",
                "stck_hgpr": "76000",
                "stck_lwpr": "73500",
            }
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("005930")
        assert isinstance(q, StockQuote)
        assert q.code == "005930"
        assert q.name == "삼성전자"
        assert q.price == 75000
        assert q.change == 1000
        assert q.change_rate == 1.35
        assert q.volume == 5000000
        assert q.open_price == 74000
        assert q.high == 76000
        assert q.low == 73500

    @pytest.mark.asyncio
    async def test_quote_zero_values(self):
        b = DBBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output": {}}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        q = await b.get_quote("999999")
        assert q.price == 0
        assert q.volume == 0

    @pytest.mark.asyncio
    async def test_orderbook_structure(self):
        b = DBBroker()
        b.token = "tok"
        data = {}
        for i in range(1, 6):
            data[f"askp{i}"] = str(75000 + i * 100)
            data[f"askp_rsqn{i}"] = str(1000 * i)
            data[f"bidp{i}"] = str(75000 - i * 100)
            data[f"bidp_rsqn{i}"] = str(1500 * i)
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output1": data}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert ob["code"] == "005930"
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5

    @pytest.mark.asyncio
    async def test_orderbook_values(self):
        b = DBBroker()
        b.token = "tok"
        data = {}
        for i in range(1, 6):
            data[f"askp{i}"] = str(75000 + i * 100)
            data[f"askp_rsqn{i}"] = str(1000 * i)
            data[f"bidp{i}"] = str(75000 - i * 100)
            data[f"bidp_rsqn{i}"] = str(1500 * i)
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output1": data}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert ob["asks"][0]["price"] == 75100
        assert ob["asks"][0]["qty"] == 1000
        assert ob["bids"][0]["price"] == 74900
        assert ob["bids"][0]["qty"] == 1500

    @pytest.mark.asyncio
    async def test_orderbook_empty(self):
        b = DBBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output1": {}}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert len(ob["asks"]) == 5  # 모두 0값으로 생성
        assert ob["asks"][0]["price"] == 0


# ═══════════════════════════════════════════════════════════════
# 9. 계좌번호 파싱
# ═══════════════════════════════════════════════════════════════

class TestDBAccountParsing:
    @pytest.mark.asyncio
    async def test_account_cano_acnt_split(self):
        """계좌번호 앞 8자리 = CANO, 나머지 = ACNT_PRDT_CD"""
        b = DBBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        captured = {}

        async def capture_get(url, **kwargs):
            captured["params"] = kwargs.get("params", {})
            m = MagicMock()
            m.status_code = 200
            m.json.return_value = {"rt_cd": "0",
                                   "output2": [{"tot_evlu_amt": 0, "dnca_tot_amt": 0,
                                                "scts_evlu_amt": 0, "evlu_pfls_smtl_amt": 0}]}
            return m

        b.client = AsyncMock()
        b.client.get = capture_get
        await b.get_balance()
        assert captured["params"]["CANO"] == "12345678"
        assert captured["params"]["ACNT_PRDT_CD"] == "01"

    @pytest.mark.asyncio
    async def test_account_parsing_different_suffix(self):
        """계좌번호 뒤 2자리가 다른 경우"""
        b = DBBroker()
        b.token = "tok"
        b.account_no = "8765432102"
        captured = {}

        async def capture_get(url, **kwargs):
            captured["params"] = kwargs.get("params", {})
            m = MagicMock()
            m.status_code = 200
            m.json.return_value = {"rt_cd": "0",
                                   "output2": [{"tot_evlu_amt": 0, "dnca_tot_amt": 0,
                                                "scts_evlu_amt": 0, "evlu_pfls_smtl_amt": 0}]}
            return m

        b.client = AsyncMock()
        b.client.get = capture_get
        await b.get_balance()
        assert captured["params"]["CANO"] == "87654321"
        assert captured["params"]["ACNT_PRDT_CD"] == "02"


# ═══════════════════════════════════════════════════════════════
# 10. 통합 시나리오
# ═══════════════════════════════════════════════════════════════

class TestDBIntegration:
    @pytest.mark.asyncio
    async def test_connect_then_buy(self):
        """연결 후 즉시 매수"""
        b = DBBroker()
        b.account_no = "1234567801"

        # connect
        connect_resp = MagicMock()
        connect_resp.status_code = 200
        connect_resp.json.return_value = {"access_token": "INTEGRATION-TOK"}

        # buy
        buy_resp = MagicMock()
        buy_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "INTG-001"}}

        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=[connect_resp, buy_resp])

        connected = await b.connect("key", "secret", "1234567801")
        assert connected is True
        assert b.token == "INTEGRATION-TOK"

        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "INTG-001"

    @pytest.mark.asyncio
    async def test_constants_url(self):
        """상수 URL 확인"""
        assert "db-fi.com" in BASE_URL
        assert "db-fi.com" in MOCK_URL
        assert BASE_URL != MOCK_URL
