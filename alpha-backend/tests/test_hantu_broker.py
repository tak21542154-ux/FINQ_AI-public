"""한국투자증권(한투) 어댑터 단위 테스트 — Mock HTTP 완전 격리"""
import httpx
import pytest
from unittest.mock import AsyncMock, MagicMock
from app.adapters.hantu_broker import HantuBroker, BASE_URL, MOCK_URL
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


class TestHantuInit:
    def test_default_mock(self):
        b = HantuBroker()
        assert b.is_mock is True
        assert b.base == MOCK_URL

    def test_real_mode(self):
        b = HantuBroker(is_mock=False)
        assert b.base == BASE_URL

    def test_initial_state(self):
        b = HantuBroker()
        assert b.token == ""
        assert b.app_key == ""


class TestHantuHeaders:
    def test_headers(self):
        b = HantuBroker()
        b.token = "tok"
        b.app_key = "key"
        b.app_secret = "secret"
        h = b._headers("VTTC8434R")
        assert h["authorization"] == "Bearer tok"
        assert h["tr_id"] == "VTTC8434R"
        assert h["appkey"] == "key"
        assert h["appsecret"] == "secret"


class TestHantuConnect:
    @pytest.mark.asyncio
    async def test_connect_success(self):
        b = HantuBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"access_token": "hantu-tok"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "1234567801")
        assert result is True
        assert b.token == "hantu-tok"

    @pytest.mark.asyncio
    async def test_connect_failure(self):
        b = HantuBroker()
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.connect("key", "secret", "12345678")
        assert result is False

    @pytest.mark.asyncio
    async def test_disconnect(self):
        b = HantuBroker()
        b.client = AsyncMock()
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_called_once()


class TestHantuBalance:
    @pytest.mark.asyncio
    async def test_balance_mock(self):
        b = HantuBroker(is_mock=True)
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        # ★rt_cd 를 담는다★ 실제 KIS 응답에는 항상 있다. 없는 응답을 흉내내던
        #   픽스처 때문에 '성공을 확인할 수 없는 응답' 이 성공처럼 통과했다.
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output2": [{"tot_evlu_amt": 10000000, "dnca_tot_amt": 5000000,
                         "scts_evlu_amt": 5000000, "evlu_pfls_smtl_amt": 200000}]
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000

    @pytest.mark.asyncio
    async def test_balance_empty_output(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output2": []}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        bal = await b.get_balance()
        assert bal.total_asset == 0

    @pytest.mark.asyncio
    async def test_balance_failure_is_not_zero(self):
        """★조회 실패를 '0원' 으로 말하지 않는다(§178)★

        요청 제한(EGW00201)으로 거절당하면 예전에는 output2 가 없어 예수금 0원을
        돌려줬다. 실제로 예수금 4억 6,455만원 계좌가 '0원' 으로 보고됐다
        (2026-08-24 실측). 매매 앱에서 이 거짓말은 '살 돈이 없다' 로 읽힌다.
        """
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "초당 거래건수를 초과하였습니다."}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError, match="초당 거래건수"):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_balance_without_rt_cd_is_failure(self):
        """rt_cd 가 없으면 성공을 확인할 수 없다 — 성공인 척하지 않는다."""
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output2": [{"tot_evlu_amt": 1}]}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        with pytest.raises(RuntimeError):
            await b.get_balance()


class TestHantuBalanceRateLimitRetry:
    """★초당 거래건수 초과(EGW00201)는 기다렸다 다시 묻는다★

    운영 KIS 점검이 2026-09-21·09-28 **두 번 다** 같은 자리에서 넘어졌다 ::
    `3.잔고 조회 KIS 잔고 조회 실패 — 원장에서 허용 가능한 초당 거래건수를
    초과하였습니다. (rt_cd=1)` (`.ai-team/KIS_VERIFY.md`). 주문 경로(`_send_order`)는
    2026-07 부터 이 재시도를 갖고 있었고 **조회만 0회**였다.
    """

    @staticmethod
    def _no_sleep(monkeypatch):
        """백오프를 0초로 — 간격 규칙은 `_retry_backoff` 쪽 몫이고 여기선 횟수를 센다."""
        import asyncio as _a

        async def _instant(_sec):
            return None

        monkeypatch.setattr(_a, "sleep", _instant)

    @staticmethod
    def _broker(payloads):
        """응답을 차례대로 돌려주는 어댑터. 마지막 응답은 소진 후 계속 재사용한다."""
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        seq = list(payloads)

        async def _get(*_a, **_kw):
            payload = seq.pop(0) if len(seq) > 1 else seq[0]
            resp = MagicMock()
            resp.json.return_value = payload
            return resp

        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=_get)
        return b

    RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
    OK = {"rt_cd": "0",
          "output2": [{"tot_evlu_amt": 464_550_000, "dnca_tot_amt": 464_550_000,
                       "scts_evlu_amt": 0, "evlu_pfls_smtl_amt": 0}]}

    @pytest.mark.asyncio
    async def test_retries_and_succeeds(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 실패 대신 **잔고**를 본다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.OK])
        bal = await b.get_balance()
        assert bal.total_asset == 464_550_000
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 가 없어도 문구로 알아본다 — 운영에서 실제로 받은 모양이 이쪽이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            self.OK,
        ])
        bal = await b.get_balance()
        assert bal.total_asset == 464_550_000
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_fails_honestly(self, monkeypatch):
        """★계속 막히면 0원이라 하지 않는다(§178)★ 세 번까지만 묻고 사유를 올린다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED])
        with pytest.raises(RuntimeError, match="초당 거래건수"):
            await b.get_balance()
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000",
                           "msg1": "계좌번호가 올바르지 않습니다."}])
        with pytest.raises(RuntimeError, match="계좌번호"):
            await b.get_balance()
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.OK])
        bal = await b.get_balance()
        assert bal.total_asset == 464_550_000
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·파라미터 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.OK])
        await b.get_balance()
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-stock/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTTC8434R"  # 기본 모의
        assert kwargs["params"]["CANO"] == "12345678"
        assert kwargs["params"]["ACNT_PRDT_CD"] == "01"
        assert kwargs["params"]["INQR_DVSN"] == "02"

    @pytest.mark.asyncio
    async def test_real_account_keeps_its_tr_id(self, monkeypatch):
        """실전 계좌의 tr_id 도 그대로다(TTTC8434R) — 재시도가 모드를 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.OK])
        b.is_mock = False
        b.base = BASE_URL
        await b.get_balance()
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "TTTC8434R"


class TestHantuHoldings:
    @pytest.mark.asyncio
    async def test_holdings_empty(self):
        """get_holdings: rt_cd=0 + output1 없음 → 빈 리스트(성공+미보유). (S3 실구현)"""
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.headers = {}
        mock_resp.json.return_value = {"rt_cd": "0", "output1": [], "ctx_area_nk100": ""}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        h = await b.get_holdings()
        assert h == []

    @pytest.mark.asyncio
    async def test_holdings_carry_orderable_quantity(self):
        """★KIS 가 주는 주문가능수량(`ord_psbl_qty`)을 그대로 싣는다(조각 ㋿¹⁹³′ᵃ³‴)★

        `hldg_qty` 는 총 보유다. 미체결 매도가 걸린 만큼은 팔 수 없는데, 화면의
        [전량] 이 총 보유를 채우면 증권사가 그때서야 거절한다.
        못 읽으면 **키를 안 만든다** — 0 으로도 `qty` 로도 넘겨짚지 않는다(§178).
        """
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.headers = {}
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output1": [
                {"pdno": "005930", "hldg_qty": "10", "ord_psbl_qty": "4",
                 "pchs_avg_pric": "74000", "evlu_amt": "750000"},
                # 그 칸이 아예 없는 응답 — 모른다고 둔다.
                {"pdno": "000660", "hldg_qty": "5",
                 "pchs_avg_pric": "180000", "evlu_amt": "905000"},
                # 숫자가 아니면 읽지 않는다.
                {"pdno": "035420", "hldg_qty": "3", "ord_psbl_qty": "",
                 "pchs_avg_pric": "200000", "evlu_amt": "603000"},
            ],
            "ctx_area_nk100": "",
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        rows = {r["symbol"]: r for r in await b.get_holdings()}
        assert rows["005930"]["qty"] == 10, "총 보유가 바뀌었다"
        assert rows["005930"]["available"] == 4.0
        assert "available" not in rows["000660"], "안 준 칸을 지어냈다"
        assert "available" not in rows["035420"], "숫자가 아닌 값을 읽었다"

    async def test_holdings_carry_code_so_account_route_keeps_them(self):
        """★한투 보유가 계좌 화면에서 통째로 버려지던 것을 막는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ)★

        `/api/account/holdings` 는 종목코드를 `code`·`stock_code`·`shcode` 에서만
        찾고(`app/api/routes/account.py:391`), 못 찾으면 `if not code: continue` 로
        그 줄을 버린다. 이 어댑터는 `symbol` 하나만 실어서 **한투 실계좌 보유가
        한 줄도 화면에 닿은 적이 없다** — 앞 조각이 실어 둔 `available` 까지 함께
        버려졌다. `symbol` 은 그대로 둔다(기존 호출부가 이 이름을 읽는다).

        종목명·현재가·손익 칸 이름은 **같은 KIS `inquire-balance` output1** 을 읽는
        형제 어댑터(`nh_broker`·`db_broker`)에서 그대로 가져왔다 — 지어낸 이름이 없다.
        """
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.headers = {}
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output1": [
                {"pdno": "005930", "prdt_name": "삼성전자", "hldg_qty": "10",
                 "pchs_avg_pric": "74000", "prpr": "75000", "evlu_amt": "750000",
                 "evlu_pfls_amt": "10000", "evlu_pfls_rt": "1.35"},
            ],
            "ctx_area_nk100": "",
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        rows = await b.get_holdings()
        assert len(rows) == 1
        r = rows[0]
        # 라우트가 실제로 보는 이름으로 코드가 있어야 버려지지 않는다.
        assert r["code"] == "005930"
        assert r["symbol"] == "005930", "기존 이름을 없애면 옛 호출부가 깨진다"
        assert r["name"] == "삼성전자"
        assert r["cur_price"] == 75000.0
        assert r["pnl"] == 10000.0
        assert r["pnl_rate"] == 1.35
        # 종전 칸은 값이 한 자도 안 바뀐다.
        assert r["qty"] == 10 and r["avg_price"] == 74000.0
        assert r["eval_amount"] == 750000.0

    async def test_holdings_missing_optional_fields_stay_zero(self):
        """★KIS 가 안 준 칸을 지어내지 않는다(§178)★

        현재가·손익 칸이 빠진 응답에서도 줄은 남아야 하고(코드는 있다), 없는 값은
        종전과 같이 0 이다 — 다른 칸에서 넘겨짚어 채우지 않는다.
        """
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.headers = {}
        mock_resp.json.return_value = {
            "rt_cd": "0",
            "output1": [
                {"pdno": "000660", "hldg_qty": "5",
                 "pchs_avg_pric": "180000", "evlu_amt": "905000"},
            ],
            "ctx_area_nk100": "",
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        r = (await b.get_holdings())[0]
        assert r["code"] == "000660"
        assert r["name"] == ""
        assert r["cur_price"] == 0.0 and r["pnl"] == 0.0 and r["pnl_rate"] == 0.0

    async def test_holdings_query_failure_returns_none(self):
        """get_holdings: 조회 실패(rt_cd!=0) → None(§178 — []와 구분)."""
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.headers = {}
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "오류"}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        assert await b.get_holdings() is None


class TestHantuHoldingsRateLimitRetry:
    """★같은 화면(잔고)의 종목 목록만 「초당 거래건수」 한 번에 넘어졌다★

    `get_balance` 는 2026-10-04 에 재시도(`_get_inquiry`)를 얻었는데, 같은 KIS
    `inquire-balance` 를 **연속조회**로 읽는 `get_holdings` 는 GET 한 번이라
    같은 거절에 `None`(=보유 판단 불가)으로 떨어졌다. `None` 은 계좌 화면의
    종목 줄을 통째로 비우고, `get_holding_qty` 도 같은 자리에서 못 세게 된다.
    """

    RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
    ONE_ROW = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
               "output1": [{"pdno": "005930", "hldg_qty": "10",
                            "pchs_avg_pric": "70000", "evlu_amt": "750000"}]}

    @staticmethod
    def _no_sleep(monkeypatch):
        import asyncio as _a

        async def _instant(_sec):
            return None

        monkeypatch.setattr(_a, "sleep", _instant)

    @staticmethod
    def _broker(payloads):
        """응답을 차례대로 돌려준다(마지막 응답은 소진 후 재사용) — 잔고 쪽과 같은 모양.

        한 항목은 본문 dict 이거나 `(본문, 응답헤더)` 쌍이다 — 연속조회는 응답
        **헤더**의 `tr_cont` 로 다음 쪽 유무를 알므로 쪽마다 다른 헤더가 필요하다.
        """
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        seq = list(payloads)

        async def _get(*_a, **_kw):
            item = seq.pop(0) if len(seq) > 1 else seq[0]
            payload, hdrs = item if isinstance(item, tuple) else (item, {})
            resp = MagicMock()
            resp.headers = hdrs
            resp.json.return_value = payload
            return resp

        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=_get)
        return b

    @pytest.mark.asyncio
    async def test_retries_and_returns_rows(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 빈 목록이 아니라 **보유 종목**을 본다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.ONE_ROW])
        rows = await b.get_holdings()
        assert rows is not None and len(rows) == 1
        assert rows[0]["symbol"] == "005930" and rows[0]["qty"] == 10
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            self.ONE_ROW,
        ])
        rows = await b.get_holdings()
        assert rows is not None and len(rows) == 1
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_returns_none(self, monkeypatch):
        """★계속 막히면 '미보유'라 하지 않는다(§178)★ 세 번까지 묻고 None 이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED])
        assert await b.get_holdings() is None
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000",
                           "msg1": "계좌번호가 올바르지 않습니다."}])
        assert await b.get_holdings() is None
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 페이지 1장 = 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ROW])
        rows = await b.get_holdings()
        assert rows is not None and len(rows) == 1
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·연속조회 파라미터 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ROW])
        await b.get_holdings()
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-stock/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTTC8434R"  # 기본 모의
        assert "tr_cont" not in kwargs["headers"]  # 첫 페이지엔 붙지 않는다
        assert kwargs["params"]["CANO"] == "12345678"
        assert kwargs["params"]["ACNT_PRDT_CD"] == "01"
        assert kwargs["params"]["CTX_AREA_NK100"] == ""

    @pytest.mark.asyncio
    async def test_continuation_page_keeps_tr_cont_and_cursor(self, monkeypatch):
        """★연속조회가 그대로 돈다★ 2쪽 요청에 `tr_cont=N` 과 커서(NK100)가 실린다."""
        self._no_sleep(monkeypatch)
        page1 = {"rt_cd": "0", "ctx_area_fk100": "FK", "ctx_area_nk100": "NK",
                 "output1": [{"pdno": "005930", "hldg_qty": "10"}]}
        page2 = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"pdno": "000660", "hldg_qty": "5"}]}
        b = self._broker([(page1, {"tr_cont": "F"}), (page2, {"tr_cont": "D"})])
        rows = await b.get_holdings()
        assert rows is not None
        assert [r["symbol"] for r in rows] == ["005930", "000660"]
        assert b.client.get.await_count == 2
        second = b.client.get.await_args_list[1]
        assert second.kwargs["headers"]["tr_cont"] == "N"
        assert second.kwargs["params"]["CTX_AREA_FK100"] == "FK"
        assert second.kwargs["params"]["CTX_AREA_NK100"] == "NK"

    @pytest.mark.asyncio
    async def test_rate_limit_on_second_page_is_retried(self, monkeypatch):
        """★2쪽에서 막혀도 기다렸다 다시 묻는다★ 반쪽 목록을 보여주지 않는다."""
        self._no_sleep(monkeypatch)
        page1 = {"rt_cd": "0", "ctx_area_fk100": "FK", "ctx_area_nk100": "NK",
                 "output1": [{"pdno": "005930", "hldg_qty": "10"}]}
        page2 = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"pdno": "000660", "hldg_qty": "5"}]}
        b = self._broker([(page1, {"tr_cont": "F"}),
                          (self.RATE_LIMITED, {}),
                          (page2, {"tr_cont": "D"})])
        rows = await b.get_holdings()
        assert rows is not None
        assert [r["symbol"] for r in rows] == ["005930", "000660"]
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_real_account_keeps_its_tr_id(self, monkeypatch):
        """실전 계좌의 tr_id 도 그대로다(TTTC8434R) — 재시도가 모드를 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.ONE_ROW])
        b.is_mock = False
        b.base = BASE_URL
        await b.get_holdings()
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "TTTC8434R"

    @pytest.mark.asyncio
    async def test_network_error_still_returns_none(self, monkeypatch):
        """네트워크 예외는 종전대로 None 이다 — 재시도가 이 규약을 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ROW])
        b.client.get = AsyncMock(side_effect=httpx.ConnectError("boom"))
        assert await b.get_holdings() is None


class TestHantuOpenOrdersRateLimitRetry:
    """★「증권사 미체결 주문」 칸만 같은 거절에 그대로 넘어졌다★

    같은 파일의 `get_balance`·`get_holdings` 는 2026-10-04 에 재시도를 얻었는데
    (`_get_inquiry`·`_get_inquiry_res`), 미체결 조회는 GET 한 번이라 「초당
    거래건수」 한 번에 `RuntimeError` 로 떨어졌다. 그 예외는 라우트가 `items: null`
    + 사유로 적어 보내고, 고객은 「정정/취소」 화면에서 자기가 걸어 둔 주문을 한 줄도
    못 봤다 — 기다렸다 다시 물으면 그대로 성공하는 거절이다.
    """

    RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
    ONE_ORDER = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"odno": "K1", "pdno": "005930", "ord_qty": "10",
                              "tot_ccld_qty": "0", "ord_unpr": "70000"}]}

    @staticmethod
    def _no_sleep(monkeypatch):
        import asyncio as _a

        async def _instant(_sec):
            return None

        monkeypatch.setattr(_a, "sleep", _instant)

    @staticmethod
    def _broker(payloads):
        """잔고·보유 쪽과 같은 모양 — 한 항목은 본문 dict 이거나 `(본문, 응답헤더)` 쌍이다."""
        b = HantuBroker()
        b.token = "tok"
        b.token_expires_at = __import__("time").time() + 86400
        b.app_key = b.app_secret = "x"
        b.account_no = "1234567801"
        seq = list(payloads)

        async def _get(*_a, **_kw):
            item = seq.pop(0) if len(seq) > 1 else seq[0]
            payload, hdrs = item if isinstance(item, tuple) else (item, {})
            resp = MagicMock()
            resp.headers = hdrs
            resp.json.return_value = payload
            return resp

        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=_get)
        return b

    @pytest.mark.asyncio
    async def test_retries_and_returns_orders(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 사유 대신 걸린 주문을 본다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.ONE_ORDER])
        rows = await b.get_open_orders()
        assert [r["odno"] for r in rows] == ["K1"]
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            self.ONE_ORDER,
        ])
        rows = await b.get_open_orders()
        assert [r["odno"] for r in rows] == ["K1"]
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_raises(self, monkeypatch):
        """★계속 막히면 「걸린 주문 없습니다」라 하지 않는다(§178)★ 세 번까지 묻고 예외다.

        미체결을 모르는데 「없다」고 하면 고객은 한 번 더 낸다 — 실자금 이중주문이다.
        """
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED])
        with pytest.raises(RuntimeError):
            await b.get_open_orders()
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000",
                           "msg1": "조회 권한 없음"}])
        with pytest.raises(RuntimeError):
            await b.get_open_orders()
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 페이지 1장 = 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ORDER])
        assert len(await b.get_open_orders()) == 1
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·CCLD_DVSN 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ORDER])
        await b.get_open_orders()
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-stock/v1/trading/inquire-daily-ccld")
        assert kwargs["headers"]["tr_id"] == "VTTC8001R"  # 기본 모의
        assert "tr_cont" not in kwargs["headers"]  # 첫 페이지엔 붙지 않는다
        assert kwargs["params"]["CCLD_DVSN"] == "02"  # ★미체결만★
        assert kwargs["params"]["CANO"] == "12345678"
        assert kwargs["params"]["ACNT_PRDT_CD"] == "01"

    @pytest.mark.asyncio
    async def test_continuation_page_keeps_tr_cont_and_cursor(self, monkeypatch):
        """★연속조회가 그대로 돈다★ 2쪽 요청에 `tr_cont=N` 과 커서(NK100)가 실린다."""
        self._no_sleep(monkeypatch)
        page1 = {"rt_cd": "0", "ctx_area_fk100": "FK", "ctx_area_nk100": "NK",
                 "output1": [{"odno": "K1"}]}
        page2 = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"odno": "K2"}]}
        b = self._broker([(page1, {"tr_cont": "F"}), (page2, {"tr_cont": "D"})])
        rows = await b.get_open_orders()
        assert [r["odno"] for r in rows] == ["K1", "K2"]
        second = b.client.get.await_args_list[1]
        assert second.kwargs["headers"]["tr_cont"] == "N"
        assert second.kwargs["params"]["CTX_AREA_FK100"] == "FK"
        assert second.kwargs["params"]["CTX_AREA_NK100"] == "NK"

    @pytest.mark.asyncio
    async def test_rate_limit_on_second_page_is_retried(self, monkeypatch):
        """★2쪽에서 막혀도 기다렸다 다시 묻는다★ 반쪽 목록도 예외도 내지 않는다."""
        self._no_sleep(monkeypatch)
        page1 = {"rt_cd": "0", "ctx_area_fk100": "FK", "ctx_area_nk100": "NK",
                 "output1": [{"odno": "K1"}]}
        page2 = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"odno": "K2"}]}
        b = self._broker([(page1, {"tr_cont": "F"}),
                          (self.RATE_LIMITED, {}),
                          (page2, {"tr_cont": "D"})])
        rows = await b.get_open_orders()
        assert [r["odno"] for r in rows] == ["K1", "K2"]
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_real_account_keeps_its_tr_id(self, monkeypatch):
        """실전 계좌의 tr_id 도 그대로다(TTTC8001R) — 재시도가 모드를 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.ONE_ORDER])
        b.is_mock = False
        b.base = BASE_URL
        await b.get_open_orders()
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "TTTC8001R"

    @pytest.mark.asyncio
    async def test_network_error_still_propagates(self, monkeypatch):
        """네트워크 예외는 종전대로 올려 보낸다 — 재시도가 이 약속을 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ORDER])
        b.client.get = AsyncMock(side_effect=httpx.ConnectError("boom"))
        with pytest.raises(httpx.ConnectError):
            await b.get_open_orders()


class TestHantuDayOrdersRateLimitRetry:
    """★재기동 대사가 읽는 「당일 주문 목록」만 아직 재시도 0회였다★

    `get_balance`·`get_holdings`·`get_open_orders` 는 2026-10-04 에 재시도를 얻었다.
    `list_day_orders` 는 `get_open_orders` 와 **같은 TR(`inquire-daily-ccld`)·같은
    연속조회 루프**인데 `CCLD_DVSN` 만 `00`(체결+미체결 전체)이라, 같은 거절에
    그대로 넘어졌다. 재기동 대사는 미결 행 수만큼 이 조회를 **연달아** 부르므로
    같은 초에 겹치는 것이 정상 동작이다 — 한 번 막히면 그 행은 `None`(판단 불가)
    → 「유지+경고」로 남고, 고객 주문 내역에 접수 여부가 확정되지 않은 줄이 머문다.

    ★`get_open_orders` 와 다른 약속 하나★ 여기서는 실패가 예외가 아니라 `None`
    이다(§178·규칙 6 — `[]` 는 「접수 안 됨 확정」의 근거라 실패를 `[]` 로 위장하면
    재무장→이중주문 창구가 된다). 그 약속은 한 글자도 바뀌지 않는다.
    """

    RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
    ONE_ORDER = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"odno": "K1", "pdno": "005930",
                              "sll_buy_dvsn_cd": "02", "ord_qty": "10",
                              "tot_ccld_qty": "0", "ord_unpr": "70000",
                              "prcs_stat_name": "접수"}]}
    EMPTY = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
             "output1": []}

    # 같은 한 벌을 되묻는다(가짜 응답 모양·sleep 우회) — 새 헬퍼 0개.
    _no_sleep = staticmethod(TestHantuOpenOrdersRateLimitRetry._no_sleep)
    _broker = staticmethod(TestHantuOpenOrdersRateLimitRetry._broker)

    @pytest.mark.asyncio
    async def test_retries_and_returns_orders(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 대사가 「판단 불가」 대신 그 주문을 본다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.ONE_ORDER])
        rows = await b.list_day_orders("20261004")
        assert rows is not None and [r["order_no"] for r in rows] == ["K1"]
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            self.ONE_ORDER,
        ])
        rows = await b.list_day_orders("20261004")
        assert rows is not None and len(rows) == 1
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_returns_none_not_empty(self, monkeypatch):
        """★계속 막히면 `[]` 가 아니라 `None` 이다(§178)★ 세 번까지 묻는다.

        `[]` 는 대사에서 「접수 안 됨 확정」(rejected)이 되고 전략이 재무장한다 —
        이미 접수된 주문 위에 한 번 더 내는 실자금 이중주문 창구다.
        """
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED])
        assert await b.list_day_orders("20261004") is None
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000", "msg1": "조회 권한 없음"}])
        assert await b.list_day_orders("20261004") is None
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 페이지 1장 = 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ORDER])
        assert len(await b.list_day_orders("20261004")) == 1
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_empty_stays_empty_list(self, monkeypatch):
        """★조회 성공 + 주문 없음은 그대로 `[]`★ 이 약속이 바뀌면 대사가 멎는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.EMPTY])
        assert await b.list_day_orders("20261004") == []

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·CCLD_DVSN=00·조회일자 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ORDER])
        await b.list_day_orders("20261004")
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-stock/v1/trading/inquire-daily-ccld")
        assert kwargs["headers"]["tr_id"] == "VTTC8001R"  # 기본 모의
        assert "tr_cont" not in kwargs["headers"]  # 첫 페이지엔 붙지 않는다
        assert kwargs["params"]["CCLD_DVSN"] == "00"  # ★체결+미체결 전체★
        assert kwargs["params"]["INQR_STRT_DT"] == "20261004"
        assert kwargs["params"]["INQR_END_DT"] == "20261004"
        assert kwargs["params"]["CANO"] == "12345678"
        assert kwargs["params"]["ACNT_PRDT_CD"] == "01"

    @pytest.mark.asyncio
    async def test_rate_limit_on_second_page_is_retried(self, monkeypatch):
        """★2쪽에서 막혀도 기다렸다 다시 묻는다★ 반쪽 목록도 `None` 도 내지 않는다."""
        self._no_sleep(monkeypatch)
        page1 = {"rt_cd": "0", "ctx_area_fk100": "FK", "ctx_area_nk100": "NK",
                 "output1": [{"odno": "K1"}]}
        page2 = {"rt_cd": "0", "ctx_area_fk100": "", "ctx_area_nk100": "",
                 "output1": [{"odno": "K2"}]}
        b = self._broker([(page1, {"tr_cont": "F"}),
                          (self.RATE_LIMITED, {}),
                          (page2, {"tr_cont": "D"})])
        rows = await b.list_day_orders("20261004")
        assert rows is not None and [r["order_no"] for r in rows] == ["K1", "K2"]
        assert b.client.get.await_count == 3
        second = b.client.get.await_args_list[1]
        assert second.kwargs["headers"]["tr_cont"] == "N"
        assert second.kwargs["params"]["CTX_AREA_NK100"] == "NK"

    @pytest.mark.asyncio
    async def test_real_account_keeps_its_tr_id(self, monkeypatch):
        """실전 계좌의 tr_id 도 그대로다(TTTC8001R) — 재시도가 모드를 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.ONE_ORDER])
        b.is_mock = False
        b.base = BASE_URL
        await b.list_day_orders("20261004")
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "TTTC8001R"

    @pytest.mark.asyncio
    async def test_network_error_still_returns_none(self, monkeypatch):
        """네트워크 예외는 종전대로 `None` 이다 — 재시도가 이 약속을 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.ONE_ORDER])
        b.client.get = AsyncMock(side_effect=httpx.ConnectError("boom"))
        assert await b.list_day_orders("20261004") is None


class TestHantuOrderFillsRateLimitRetry:
    """★대사의 ①번 갈래 — 「체결 조회」만 아직 재시도 0회였다★

    같은 TR(`inquire-daily-ccld`)의 `list_day_orders` 는 2026-10-04 에 재시도를
    얻었는데(`1582583b2`), 주문번호로 체결을 확인하는 이 자리는 GET 한 번이었다.
    대사(`_reconcile_one`)는 주문번호가 있는 행마다 **먼저** 이 조회를 부른다 —
    「초당 거래건수」 한 번에 거절 본문(`output1` 없음)이 그대로 읽혀 `found: False`
    가 되고, 대사는 ★이미 체결된 주문을 「체결 미확정」(유지+경고)★ 으로 남긴다.

    ★이 자리의 약속★ 실패는 예외도 `None` 도 아니라 `found: False` + 사유다.
    그 약속은 한 글자도 바뀌지 않는다 — 체결을 위조하지 않는다(§178).
    """

    RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
    FILLED = {"rt_cd": "0", "output1": [
        {"odno": "0000000K1", "pdno": "005930", "ord_qty": "10",
         "tot_ccld_qty": "10", "avg_prvs": "70500", "prcs_stat_name": "완료"}]}
    OTHER_ORDER_ONLY = {"rt_cd": "0", "output1": [
        {"odno": "K9", "pdno": "005930", "ord_qty": "5",
         "tot_ccld_qty": "5", "avg_prvs": "1000", "prcs_stat_name": "완료"}]}

    # 같은 한 벌을 되묻는다(가짜 응답 모양·sleep 우회) — 새 헬퍼 0개.
    _no_sleep = staticmethod(TestHantuOpenOrdersRateLimitRetry._no_sleep)
    _broker = staticmethod(TestHantuOpenOrdersRateLimitRetry._broker)

    @pytest.mark.asyncio
    async def test_retries_and_finds_the_fill(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 대사가 「미확정」 대신 체결을 확정한다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.FILLED])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is True
        assert got["filled_qty"] == 10 and got["filled_price"] == 70500.0
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            self.FILLED,
        ])
        assert (await b.get_order_fills("K1", "20261004"))["found"] is True
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_stays_not_found_with_reason(self, monkeypatch):
        """★계속 막히면 종전과 같은 모양으로 사유를 낸다★ 세 번까지 묻는다.

        `found: True` 를 위조하면 대사가 체결을 꾸며 낸다(§178) — 그래서 끝까지
        막힌 회는 `found: False` + `status_name`(사유) 그대로다.
        """
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is False and got["filled_qty"] == 0
        assert "초당 거래건수" in got["status_name"]
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000", "msg1": "조회 권한 없음"}])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is False and got["status_name"] == "조회 권한 없음"
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.FILLED])
        assert (await b.get_order_fills("K1", "20261004"))["found"] is True
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_order_not_in_list_is_still_not_found(self, monkeypatch):
        """★조회 성공 + 그 주문번호가 없음은 그대로 `found: False`★ 약속 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.OTHER_ORDER_ONLY])
        assert (await b.get_order_fills("K1", "20261004"))["found"] is False

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·CCLD_DVSN=00·조회일자 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.FILLED])
        await b.get_order_fills("K1", "20261004")
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-stock/v1/trading/inquire-daily-ccld")
        assert kwargs["headers"]["tr_id"] == "VTTC8001R"  # 기본 모의
        assert "tr_cont" not in kwargs["headers"]  # 연속조회를 쓰지 않는 자리다
        assert kwargs["params"]["CCLD_DVSN"] == "00"
        assert kwargs["params"]["INQR_STRT_DT"] == "20261004"
        assert kwargs["params"]["INQR_END_DT"] == "20261004"
        assert kwargs["params"]["ODNO"] == ""  # 종전대로 전 행을 받아 와서 고른다
        assert kwargs["params"]["CANO"] == "12345678"
        assert kwargs["params"]["ACNT_PRDT_CD"] == "01"

    @pytest.mark.asyncio
    async def test_real_account_keeps_its_tr_id(self, monkeypatch):
        """실전 계좌의 tr_id 도 그대로다(TTTC8001R) — 재시도가 모드를 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.FILLED])
        b.is_mock = False
        b.base = BASE_URL
        await b.get_order_fills("K1", "20261004")
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "TTTC8001R"

    @pytest.mark.asyncio
    async def test_network_error_still_propagates(self, monkeypatch):
        """네트워크 예외는 종전대로 올라간다 — 대사가 그 예외를 「유지」로 받는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.FILLED])
        b.client.get = AsyncMock(side_effect=httpx.ConnectError("boom"))
        with pytest.raises(httpx.ConnectError):
            await b.get_order_fills("K1", "20261004")


class TestHantuOrderFillsPagination:
    """★당일 주문이 100건을 넘는 계좌에서는 「체결 조회」가 첫 쪽만 봤다★

    KIS 는 `inquire-daily-ccld` 를 ~100건 단위로 쪽을 나눠 준다(연속조회
    `tr_cont` 헤더 + `CTX_AREA_FK100`/`NK100`). 같은 TR 을 쓰는
    `list_day_orders` 는 처음부터 전 쪽을 따라갔는데(`MAX_PAGES=10`),
    주문번호로 체결을 확인하는 이 자리는 ★첫 쪽만★ 훑고 `found: False` 였다.

    ⟹ 막 낸 주문이 2쪽에 있으면 체결 폴링(`order_engine._check_fill`·
    `_poll_fill_once`)과 재기동 대사가 그것을 「판단 불가 · 유지+경고」로 받아,
    ★이미 체결된 주문이 「체결 미확정」★ 으로 고객 주문 내역에 머물렀다.

    ★약속은 한 글자도 바뀌지 않는다★ 끝까지 못 찾으면 그대로 `found: False`
    + 사유다 — 체결을 위조하지 않는다(§178).
    """

    # 같은 한 벌을 되묻는다(가짜 응답 모양·sleep 우회) — 새 헬퍼 0개.
    _no_sleep = staticmethod(TestHantuOrderFillsRateLimitRetry._no_sleep)
    _broker = staticmethod(TestHantuOrderFillsRateLimitRetry._broker)
    RATE_LIMITED = TestHantuOrderFillsRateLimitRetry.RATE_LIMITED
    FILLED = TestHantuOrderFillsRateLimitRetry.FILLED

    # 1쪽: 다른 주문만 + 다음 쪽 커서 / 2쪽: 찾는 주문
    PAGE1_OTHERS = {"rt_cd": "0", "ctx_area_fk100": "FK1", "ctx_area_nk100": "NK1",
                    "output1": [{"odno": "K9", "pdno": "005930", "ord_qty": "5",
                                 "tot_ccld_qty": "5", "avg_prvs": "1000",
                                 "prcs_stat_name": "완료"}]}

    @pytest.mark.asyncio
    async def test_fill_on_second_page_is_found(self, monkeypatch):
        """★2쪽에 있는 체결을 찾는다★ 종전에는 「체결 미확정」으로 남던 주문이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                          (self.FILLED, {"tr_cont": "D"})])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is True
        assert got["filled_qty"] == 10 and got["filled_price"] == 70500.0
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_continuation_page_keeps_tr_cont_and_cursor(self, monkeypatch):
        """2쪽 요청에 `tr_cont=N` 과 커서(FK100/NK100)가 실린다 — `list_day_orders` 와 같다."""
        self._no_sleep(monkeypatch)
        b = self._broker([(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                          (self.FILLED, {"tr_cont": "D"})])
        await b.get_order_fills("K1", "20261004")
        first, second = b.client.get.await_args_list
        assert "tr_cont" not in first.kwargs["headers"]      # 첫 쪽은 종전과 같다
        assert first.kwargs["params"]["CTX_AREA_FK100"] == ""
        assert first.kwargs["params"]["CTX_AREA_NK100"] == ""
        assert second.kwargs["headers"]["tr_cont"] == "N"
        assert second.kwargs["params"]["CTX_AREA_FK100"] == "FK1"
        assert second.kwargs["params"]["CTX_AREA_NK100"] == "NK1"
        # tr_id·주소·CCLD_DVSN 은 쪽이 바뀌어도 그대로다
        assert second.kwargs["headers"]["tr_id"] == "VTTC8001R"
        assert second.kwargs["params"]["CCLD_DVSN"] == "00"

    @pytest.mark.asyncio
    async def test_found_on_first_page_stops_there(self, monkeypatch):
        """★찾으면 즉시 멈춘다★ 다음 쪽 커서가 와 있어도 더 묻지 않는다(한도를 덜 먹는다)."""
        self._no_sleep(monkeypatch)
        page1 = dict(self.FILLED, ctx_area_fk100="FK1", ctx_area_nk100="NK1")
        b = self._broker([(page1, {"tr_cont": "F"}), (self.FILLED, {"tr_cont": "D"})])
        assert (await b.get_order_fills("K1", "20261004"))["found"] is True
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_rate_limit_on_second_page_is_retried(self, monkeypatch):
        """2쪽에서 「초당 거래건수」에 막히면 ★그 쪽을 다시 묻는다★ — 재시도 한 벌 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                          (self.RATE_LIMITED, {}),
                          (self.FILLED, {"tr_cont": "D"})])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is True
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_absent_across_all_pages_is_not_found(self, monkeypatch):
        """★전 쪽을 훑어도 없으면 그대로 `found: False`★ 「물어봤고 그 주문이 없다」다."""
        self._no_sleep(monkeypatch)
        last = {"rt_cd": "0", "msg1": "정상처리 되었습니다.",
                "output1": [{"odno": "K8", "ord_qty": "1", "tot_ccld_qty": "1"}]}
        b = self._broker([(self.PAGE1_OTHERS, {"tr_cont": "F"}), (last, {"tr_cont": "D"})])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is False and got["filled_qty"] == 0
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_page_cap_stops_and_does_not_fake_a_fill(self, monkeypatch):
        """★쪽 상한(10)에서 멈춘다★ 끝없이 커서가 와도 `found: False` 로 끝난다(§178)."""
        self._no_sleep(monkeypatch)
        b = self._broker([(self.PAGE1_OTHERS, {"tr_cont": "F"})])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is False
        assert b.client.get.await_count == 10

    @pytest.mark.asyncio
    async def test_rejection_is_not_paginated(self, monkeypatch):
        """★거절에는 커서가 없다★ rate-limit 이 아닌 거절은 종전처럼 한 번에 끝난다."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000", "msg1": "조회 권한 없음"}])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is False and got["status_name"] == "조회 권한 없음"
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_single_page_account_asks_once(self, monkeypatch):
        """주문이 100건 미만인 계좌(커서 없음)는 ★종전과 한 번도 다르지 않다★ — 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "0", "msg1": "정상처리 되었습니다.", "output1": []}])
        got = await b.get_order_fills("K1", "20261004")
        assert got["found"] is False
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_network_error_on_second_page_still_propagates(self, monkeypatch):
        """2쪽에서 끊기면 종전대로 예외가 올라간다 — 호출부가 「유지」로 받는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([(self.PAGE1_OTHERS, {"tr_cont": "F"})])
        calls = {"n": 0}
        real_get = b.client.get

        async def _get(*a, **kw):
            calls["n"] += 1
            if calls["n"] > 1:
                raise httpx.ConnectError("boom")
            return await real_get(*a, **kw)

        b.client.get = AsyncMock(side_effect=_get)
        with pytest.raises(httpx.ConnectError):
            await b.get_order_fills("K1", "20261004")


# ── Mock 헬퍼: 주문 경로(토큰발급→hashkey→주문) URL 분기 ──────────────────────
# 2026-07 프로덕션 변경: buy/sell/modify/cancel 이 주문 POST 전에
#   1) ensure_token() → POST /oauth2/tokenP (토큰 발급)
#   2) _order_headers() → POST /uapi/hashkey (본문 HASH)
# 를 먼저 호출한다. 단일 return_value mock 은 이 순서를 못 맞춰 rt_cd 파싱이
# 어긋난다 → URL 로 분기해 각 호출에 맞는 응답을 돌려주는 side_effect 를 쓴다.
def _make_json_resp(payload):
    r = MagicMock()
    r.status_code = 200
    r.json.return_value = payload
    return r


def _order_post_router(order_payload):
    """POST side_effect: URL 로 토큰/hashkey/주문 응답 분기."""
    token_resp = _make_json_resp({"access_token": "issued-tok", "expires_in": 86400})
    hash_resp = _make_json_resp({"HASH": "hashed-body"})
    order_resp = _make_json_resp(order_payload)

    async def _post(url, *args, **kwargs):
        if "/oauth2/tokenP" in url:
            return token_resp
        if "/uapi/hashkey" in url:
            return hash_resp
        return order_resp

    return _post


class TestHantuBuySell:
    @pytest.mark.asyncio
    async def test_buy_success_mock(self):
        b = HantuBroker(is_mock=True)
        b.token = "tok"
        b.account_no = "1234567801"
        b.client = AsyncMock()
        b.client.post = AsyncMock(
            side_effect=_order_post_router({"rt_cd": "0", "output": {"ODNO": "HT001"}}))
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is True
        assert result.order_no == "HT001"

    @pytest.mark.asyncio
    async def test_buy_failure(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "잔고 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_sell_success(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        b.client = AsyncMock()
        b.client.post = AsyncMock(
            side_effect=_order_post_router({"rt_cd": "0", "output": {"ODNO": "HT002"}}))
        result = await b.sell("005930", 5, 76000.0)
        assert result.success is True

    @pytest.mark.asyncio
    async def test_sell_market_order(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        b.client = AsyncMock()
        b.client.post = AsyncMock(
            side_effect=_order_post_router({"rt_cd": "0", "output": {"ODNO": "HT003"}}))
        result = await b.sell("005930", 5, 0, "시장가")
        assert result.success is True


class TestHantuModifyCancel:
    @pytest.mark.asyncio
    async def test_modify(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "HT001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("HT001", 5, 76000.0)
        assert result.success is True
        # order-rvsecncl 엔드포인트로 정정(01) TR 이 실제 호출됐는지 검증
        called_url = b.client.post.call_args[0][0]
        assert "order-rvsecncl" in called_url
        assert b.client.post.call_args.kwargs["json"]["RVSE_CNCL_DVSN_CD"] == "01"

    @pytest.mark.asyncio
    async def test_modify_rejected(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "1", "msg1": "정정 불가 주문"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.modify_order("HT001", 5, 76000.0)
        assert result.success is False  # 거부 시 정직하게 실패 반환

    @pytest.mark.asyncio
    async def test_cancel(self):
        b = HantuBroker()
        b.token = "tok"
        b.account_no = "1234567801"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"rt_cd": "0", "output": {"ODNO": "HT001"}}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=mock_resp)
        result = await b.cancel_order("HT001")
        assert result.success is True
        assert b.client.post.call_args.kwargs["json"]["RVSE_CNCL_DVSN_CD"] == "02"


class TestHantuQuote:
    @pytest.mark.asyncio
    async def test_quote(self):
        b = HantuBroker()
        b.token = "tok"
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "output": {"hts_kor_isnm": "삼성전자", "stck_prpr": 75000, "prdy_vrss": 1000,
                       "prdy_ctrt": 1.35, "acml_vol": 5000000, "stck_oprc": 74000,
                       "stck_hgpr": 76000, "stck_lwpr": 73500}
        }
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        # get_quote 는 GET 전에 ensure_token() → POST /oauth2/tokenP 를 호출한다.
        # (b.token_expires_at=0 이므로 재발급 경로) 토큰 발급 POST 를 mock.
        b.client.post = AsyncMock(
            return_value=_make_json_resp({"access_token": "issued-tok", "expires_in": 86400}))
        q = await b.get_quote("005930")
        assert q.price == 75000
        assert q.name == "삼성전자"

    @pytest.mark.asyncio
    async def test_orderbook(self):
        b = HantuBroker()
        b.token = "tok"
        data = {}
        for i in range(1, 6):
            data[f"askp{i}"] = 75000 + i * 100
            data[f"askp_rsqn{i}"] = 1000 * i
            data[f"bidp{i}"] = 75000 - i * 100
            data[f"bidp_rsqn{i}"] = 1500 * i
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"output1": data}
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=mock_resp)
        ob = await b.get_orderbook("005930")
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5
        assert ob["asks"][0]["price"] == 75100


class TestHantuQuoteRateLimitRetry:
    """★시세 한 자리만 아직 재시도 0회였다 — 그리고 그 실패는 「0원」으로 흘렀다★

    같은 파일의 잔고·보유·미체결·당일주문·체결 조회는 2026-10-04 에 재시도를
    얻었는데(`_get_inquiry`), 화면·엔진이 가장 자주 부르는 현재가 조회는 GET
    한 번이었다. 「초당 거래건수」 거절 본문에는 `output` 이 없어
    `.get("output", {})` 가 빈 dict 를 읽고 ★현재가 0원★ 이 되었다 — 엔진은 0원을
    '시세 없음' 으로 읽어(`_get_current_price` → `current_price <= 0`) 그 회차
    점검을 통째로 건너뛰고 고객 화면에 「시세를 가져오지 못해 이번 점검을
    건너뛰었습니다」 를 찍는다. 시세는 멀쩡한데, 기다렸다 다시 물으면 그대로
    성공하는 거절이다.

    ★이 자리의 약속★ 실패는 예외도 `None` 도 아니라 ★0원 시세★ 다. 그 약속은
    한 글자도 바뀌지 않는다 — 끝까지 막힌 회는 종전처럼 0원을 돌려준다(§178 ·
    0원을 가짜 가격으로 메우면 주문 판단이 통째로 틀어진다).
    """

    RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
    PRICED = {"rt_cd": "0", "output": {
        "hts_kor_isnm": "삼성전자", "stck_prpr": 75000, "prdy_vrss": 1000,
        "prdy_ctrt": 1.35, "acml_vol": 5000000, "stck_oprc": 74000,
        "stck_hgpr": 76000, "stck_lwpr": 73500}}

    # 같은 한 벌을 되묻는다(가짜 응답 모양·sleep 우회) — 새 헬퍼 0개.
    _no_sleep = staticmethod(TestHantuOpenOrdersRateLimitRetry._no_sleep)
    _broker = staticmethod(TestHantuOpenOrdersRateLimitRetry._broker)

    @pytest.mark.asyncio
    async def test_retries_and_returns_the_real_price(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 0원 대신 실제 현재가를 본다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.PRICED])
        q = await b.get_quote("005930")
        assert q.price == 75000 and q.name == "삼성전자"
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        self._no_sleep(monkeypatch)
        b = self._broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            self.PRICED,
        ])
        assert (await b.get_quote("005930")).price == 75000
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_returns_zero_quote(self, monkeypatch):
        """★계속 막히면 종전과 똑같이 0원 시세다★ 세 번까지 묻는다.

        가짜 가격을 지어내면 엔진이 그 값으로 진입·청산을 판단한다(§178) —
        그래서 끝까지 막힌 회는 0원 그대로다. 호출부는 0원을 '시세 없음' 으로
        보류하도록 이미 쓰여 있다.
        """
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED])
        q = await b.get_quote("005930")
        assert q.price == 0 and q.name == ""
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다.

        종목코드 오류 같은 거절은 종전처럼 ★곧바로★ 0원이 된다 — 느려지면 안 된다.
        """
        self._no_sleep(monkeypatch)
        b = self._broker([{"rt_cd": "1", "msg_cd": "40580000",
                           "msg1": "조회할 자료가 없습니다."}])
        assert (await b.get_quote("005930")).price == 0
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 호출 1회."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.PRICED])
        assert (await b.get_quote("005930")).price == 75000
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·신구 파라미터 병행 그대로.

        2026-07-03 실키 검증에서 고친 자리다 — 구명칭(`FID_COND_MRKT_DIV_CD`)만
        보내면 rt_cd=2 로 0원이 된다. 신·구 둘 다 보내는 것이 그 수정이다.
        """
        self._no_sleep(monkeypatch)
        b = self._broker([self.PRICED])
        await b.get_quote("005930")
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-stock/v1/quotations/inquire-price")
        assert kwargs["headers"]["tr_id"] == "FHKST01010100"
        assert "tr_cont" not in kwargs["headers"]  # 연속조회를 쓰지 않는 자리다
        assert kwargs["params"]["FID_COND_MRKT_DIV_CODE"] == "J"
        assert kwargs["params"]["FID_COND_MRKT_DIV_CD"] == "J"
        assert kwargs["params"]["FID_INPUT_ISCD"] == "005930"

    @pytest.mark.asyncio
    async def test_tr_id_is_the_same_in_real_mode(self, monkeypatch):
        """시세 TR 은 모의·실전이 같은 tr_id 다 — 재시도가 그걸 바꾸지 않는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.RATE_LIMITED, self.PRICED])
        b.is_mock = False
        b.base = BASE_URL
        await b.get_quote("005930")
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "FHKST01010100"

    @pytest.mark.asyncio
    async def test_token_failure_still_short_circuits_to_zero(self, monkeypatch):
        """★토큰이 없으면 종전대로 GET 을 아예 안 보내고 0원이다★ 가드 그대로."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.PRICED])
        b.token = ""
        b.client.post = AsyncMock(return_value=_make_json_resp({}))
        q = await b.get_quote("005930")
        assert q.price == 0
        assert b.client.get.await_count == 0

    @pytest.mark.asyncio
    async def test_network_error_still_propagates(self, monkeypatch):
        """네트워크 예외는 종전대로 올라간다 — 호출부가 그 예외를 받는다."""
        self._no_sleep(monkeypatch)
        b = self._broker([self.PRICED])
        b.client.get = AsyncMock(side_effect=httpx.ConnectError("boom"))
        with pytest.raises(httpx.ConnectError):
            await b.get_quote("005930")
