"""KisDerivativesBroker 시세·잔고·보유 — 「초당 거래건수」 거절에 다시 묻는가.

★왜 냈나(2026-10-04)★ 국내주식(`HantuBroker`)은 운영 KIS 점검이 2026-09-21·09-28
두 번 다 같은 자리에서 넘어진 뒤 조회 여섯 자리 전부에 재시도를 얻었고
(`.ai-team/KIS_VERIFY.md` · `a370610e0`~`42d8e6890`), 해외주식도 닫혔다
(`fa0028588`). 그런데 **국내 선물·옵션 어댑터는 그 한 벌을 상속만 하고 제 TR
(FHMIF1000/1001·CTFO6118R/VTFO6118R)을 재시도 0회로 두고 있었다** —
`self.client.get` 을 한 번 던지고 끝이었다
(`_is_rate_limited`·`_retry_backoff`·`_get_inquiry` → 이 파일 0건이었다).

★그 한 번이 빗나가면 무슨 일이 났나★ 거절 본문에는 `output`·`output1`·`output2`
가 없다.
  · 시세 → `output` 없음 → **현재가 0원** → 엔진이 '시세 없음' 으로 읽어 그 회차
    점검을 통째로 건너뛰고 「시세를 가져오지 못해 이번 점검을 건너뛰었습니다」
  · 잔고 → `output2` 없음 → 후보키 읽기가 전부 0.0 → **예탁총액·주문가능현금 0원**
  · 보유 → `output1` 없음 → **포지션 0줄** (「다 청산됐다」로 읽힌다)
「국내선물옵션」 자산군을 쓰는 고객이 그 화면을 본다. 그리고 그 거절은
★잠깐 기다렸다 다시 물으면 그대로 성공하는 거절★ 이다.

★끝까지 막힌 회(§178)★ 종전과 한 글자도 다르지 않다 — 0원 시세·0 잔고·빈 목록.
가짜 시세·가짜 잔고·가짜 포지션을 지어내지 않는다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.hantu_broker import BASE_URL
from app.adapters.kis_derivatives_broker import KisDerivativesBroker


RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
OTHER_REJECTION = {"rt_cd": "1", "msg_cd": "40580000",
                   "msg1": "조회할 자료가 없습니다."}
QUOTED = {"rt_cd": "0",
          "output": {"futs_prpr": "341.25", "futs_prdy_vrss": "-1.50",
                     "prdy_ctrt": "-0.44", "acml_vol": "123456",
                     "futs_oprc": "342.00", "futs_hgpr": "343.10",
                     "futs_lwpr": "340.05"}}
BALANCED = {"rt_cd": "0",
            "output1": [{"shtn_pdno": "101W9000", "prdt_name": "KOSPI200 선물",
                         "cblc_qty": "2", "sll_buy_dvsn_cd": "02",
                         "pchs_avg_pric": "340.10", "prpr": "341.25",
                         "evlu_pfls_amt": "575000"}],
            "output2": {"dnca_cash": "50000000", "ord_psbl_cash": "12000000",
                        "evlu_amt": "17062500", "evlu_pfls_amt": "575000",
                        "evlu_pfls_rt": "1.15"}}


def _no_sleep(monkeypatch):
    import asyncio as _a

    async def _instant(_sec):
        return None

    monkeypatch.setattr(_a, "sleep", _instant)


def _broker(payloads, *, is_mock=True, asset_class="kr_futures"):
    """`_headers` 는 진짜를 쓴다 — 보내는 요청이 0글자 안 바뀌었는지 보려면 그래야 한다."""
    import time as _t

    b = KisDerivativesBroker(is_mock=is_mock, asset_class=asset_class)
    b.token = "tok"
    b.token_expires_at = _t.time() + 86400
    b.app_key = b.app_secret = "x"
    b.account_no = "1234567801"
    seq = list(payloads)

    async def _get(*_a, **_kw):
        payload = seq.pop(0) if len(seq) > 1 else seq[0]
        resp = MagicMock()
        resp.headers = {}
        resp.json.return_value = payload
        return resp

    b.client = AsyncMock()
    b.client.get = AsyncMock(side_effect=_get)
    return b


class TestDerivativesQuoteRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_returns_the_real_price(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 엔진이 그 회차 점검을 건너뛰지 않는다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, QUOTED])
        q = await b.get_quote("101W9000")
        assert q.price == 341.25
        assert q.volume == 123456
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        _no_sleep(monkeypatch)
        b = _broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            QUOTED,
        ])
        assert (await b.get_quote("101W9000")).price == 341.25
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_returns_zero_price(self, monkeypatch):
        """★계속 막히면 세 번까지 묻고, 그래도 막히면 종전과 똑같이 0원이다★

        가짜 가격을 지어내면 엔진이 그 값으로 진입·청산을 판단한다(§178).
        """
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED])
        assert (await b.get_quote("101W9000")).price == 0.0
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        _no_sleep(monkeypatch)
        b = _broker([OTHER_REJECTION])
        assert (await b.get_quote("101W9000")).price == 0.0
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 호출 1회."""
        _no_sleep(monkeypatch)
        b = _broker([QUOTED])
        assert (await b.get_quote("101W9000")).price == 341.25
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged_futures(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·선물 TR·시장분류 F 그대로."""
        _no_sleep(monkeypatch)
        b = _broker([QUOTED])
        await b.get_quote("101w9000")
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-futureoption/v1/quotations/inquire-price")
        assert kwargs["headers"]["tr_id"] == "FHMIF10000000"
        assert "tr_cont" not in kwargs["headers"]  # 연속조회를 쓰지 않는 자리다
        p = kwargs["params"]
        assert p["FID_COND_MRKT_DIV_CODE"] == "F"
        assert p["FID_INPUT_ISCD"] == "101W9000"  # 대문자 정규화도 그대로

    @pytest.mark.asyncio
    async def test_option_tr_survives_every_retry(self, monkeypatch):
        """★옵션 갈래는 재시도가 선물로 바꿔치지 않는다★ TR·시장분류 둘 다 옵션이다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, QUOTED], asset_class="kr_options")
        await b.get_quote("201W9320")
        assert b.client.get.await_count == 2
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "FHMIF10010000"
            assert call.kwargs["params"]["FID_COND_MRKT_DIV_CODE"] == "O"


class TestDerivativesBalanceRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_returns_the_real_balance(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 0원 대신 제 예탁금을 본다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, BALANCED])
        bal = await b.get_balance()
        assert bal.total_asset == 50000000
        assert bal.available_cash == 12000000
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_returns_zero(self, monkeypatch):
        """★계속 막히면 종전과 똑같이 0 잔고다★ 가짜 잔고를 지어내지 않는다(§178)."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED])
        bal = await b.get_balance()
        assert bal.total_asset == 0.0 and bal.available_cash == 0.0
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """rate-limit 이 아닌 거절은 종전처럼 ★곧바로★ 0 잔고다 — 느려지면 안 된다."""
        _no_sleep(monkeypatch)
        b = _broker([OTHER_REJECTION])
        assert (await b.get_balance()).total_asset == 0.0
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 호출 1회 — 종전과 같다."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        assert (await b.get_balance()).total_asset == 50000000
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """주소·모의 TR·증거금구분·연속조회 커서 그대로."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        await b.get_balance()
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-futureoption/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTFO6118R"
        p = kwargs["params"]
        assert p["CANO"] == "12345678" and p["ACNT_PRDT_CD"] == "01"
        assert p["MGNA_DVSN"] == "01" and p["EXCC_STAT_CD"] == "1"
        assert p["CTX_AREA_FK200"] == "" and p["CTX_AREA_NK200"] == ""

    @pytest.mark.asyncio
    async def test_real_mode_tr_id_on_every_retry(self, monkeypatch):
        """실전 TR 은 CTFO6118R 이다 — 재시도가 그걸 바꾸지 않는다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, BALANCED], is_mock=False)
        b.base = BASE_URL
        await b.get_balance()
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "CTFO6118R"


class TestDerivativesHoldingsRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_returns_the_rows(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객 계좌 화면에 포지션 줄이 선다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, BALANCED])
        rows = await b.get_holdings()
        assert len(rows) == 1
        assert rows[0]["symbol"] == "101W9000" and rows[0]["code"] == "101W9000"
        assert rows[0]["quantity"] == 2 and rows[0]["side"] == "buy"
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_still_returns_empty(self, monkeypatch):
        """★계속 막히면 종전과 똑같이 빈 목록이다★ 포지션을 지어내지 않는다(§178)."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED])
        assert await b.get_holdings() == []
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """rate-limit 이 아닌 거절은 종전처럼 ★곧바로★ 빈 목록이다."""
        _no_sleep(monkeypatch)
        b = _broker([OTHER_REJECTION])
        assert await b.get_holdings() == []
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 호출 1회 — 종전과 같다."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        assert len(await b.get_holdings()) == 1
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_short_side_survives_retry(self, monkeypatch):
        """★매도진입(숏)은 재시도 뒤에도 매도다★ 방향을 잘못 읽으면 리스크가 뒤집힌다."""
        _no_sleep(monkeypatch)
        short = {"rt_cd": "0", "output2": {},
                 "output1": [dict(BALANCED["output1"][0], sll_buy_dvsn_cd="01")]}
        b = _broker([RATE_LIMITED, short])
        rows = await b.get_holdings()
        assert rows[0]["side"] == "sell"
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """잔고와 같은 TR·같은 파라미터를 그대로 보낸다."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        await b.get_holdings()
        _args, kwargs = b.client.get.await_args
        url = _args[0] if _args else kwargs.get("url")
        assert url.endswith("/uapi/domestic-futureoption/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTFO6118R"
        assert kwargs["params"]["MGNA_DVSN"] == "01"


class TestDerivativesOrderbookInheritsTheRetry:
    @pytest.mark.asyncio
    async def test_orderbook_retries_because_it_is_built_on_the_quote(self, monkeypatch):
        """호가는 `get_quote` 위에 서 있다 — 그 한 벌을 그대로 물려받는다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, QUOTED])
        ob = await b.get_orderbook("101W9000")
        assert ob["asks"] and ob["asks"][0]["price"] == 341.25
        assert b.client.get.await_count == 2
