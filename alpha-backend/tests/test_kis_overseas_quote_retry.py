"""KisOverseasBroker.get_quote — 「초당 거래건수」 거절에 다시 묻는가.

★왜 냈나(2026-10-04)★ 이 파일의 조회 여섯 자리 중 ★시세만★ 재시도가 0회로
남아 있었다. 잔고·보유·체결·미체결은 2026-10-04 에 전부 형제 한 벌
(`_get_inquiry` → `_is_rate_limited`·`_retry_backoff`)로 옮겨졌는데
(`fa0028588`·`d9a572f03`·`175aad370`·`821460548`·`35a8ff448`),
`get_quote` 는 `self.client.get` 을 한 번 던지고 끝이었다.

★그 한 번이 빗나가면 무슨 일이 났나★ 거절 본문에는 `output` 이 없다 →
`last` 가 0 → 거래소 셋(NAS·NYS·AMS)을 다 돌고 ★현재가 $0.00★ 을 돌려줬다.
  · 고객 화면 → 「이 종목이 0달러」
  · 시장가 주문 → `_order_price` 가 0.0 → `_place` 가 「해외주식 가격 조회
    실패 — 주문 불가」 로 ★주문을 내지 않는다★
그리고 그 거절은 ★잠깐 기다렸다 다시 물으면 그대로 성공하는 거절★ 이다.

★이 시험이 못 박는 것★ ① 막혔다 열리면 제 가격을 본다 ② rate-limit 이 아닌
거절은 다시 묻지 않는다 ③ 막히지 않은 회는 호출 1회 ④ 보내는 요청이 0글자
안 바뀐다 ⑤ 끝까지 막힌 회는 ★종전과 같은 값★ 이고 예외를 올리지 않는다
(실자금 주문 경로가 그 0 을 보고 거절하는 자리라 — 0줄 바꿈).
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.hantu_broker import BASE_URL, MOCK_URL
from app.adapters.kis_overseas_broker import KisOverseasBroker


RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
NO_PERMISSION = {"rt_cd": "1", "msg_cd": "40570000",
                 "msg1": "해외주식 서비스 신청이 되어있지 않습니다."}
PRICED = {"rt_cd": "0",
          "output": {"last": "180.25", "diff": "1.5", "rate": "0.84",
                     "tvol": "52000000", "open": "179.0", "high": "181.2",
                     "low": "178.4"}}
# rt_cd=0 인데 그 거래소에 그 심볼이 없는 회 — 다음 거래소로 넘어가는 자리다.
NOT_ON_THIS_EXCD = {"rt_cd": "0", "output": {}}


def _no_sleep(monkeypatch):
    import asyncio as _a

    async def _instant(_sec):
        return None

    monkeypatch.setattr(_a, "sleep", _instant)


def _broker(payloads, *, is_mock=True):
    """`_headers` 는 진짜를 쓴다 — 보내는 요청이 0글자 안 바뀌었는지 보려면 그래야 한다."""
    import time as _t

    b = KisOverseasBroker(is_mock=is_mock)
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


class TestOverseasQuoteRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_returns_the_real_price(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 $0.00 대신 제 현재가를 본다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, PRICED])
        q = await b.get_quote("AAPL")
        assert q.price == 180.25
        assert q.change == 1.5
        assert q.volume == 52000000
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_the_cached_symbol_is_where_it_actually_hurt(self, monkeypatch):
        """★종전 코드가 여기서 「$0.00」 을 돌려줬다★

        거래소 폴백(NAS→NYS→AMS)이 ★첫 조회의 rate-limit 을 우연히 가려 줬다★ —
        막힌 NAS 다음에 NYS 가 열리면 가격이 왔다. 그런데 한 번 찾은 심볼은
        `_excd_cache` 에 박혀 ★그 거래소 하나만★ 묻는다 = 가려 줄 다음 칸이 없다.
        고객이 미국주식 화면을 같은 초에 두 번 새로고침하는 회가 바로 이 자리다.
        """
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, PRICED])
        b._excd_cache["AAPL"] = "NAS"
        q = await b.get_quote("AAPL")
        assert q.price == 180.25
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_retries_up_to_three_times(self, monkeypatch):
        """세 번째에 열려도 가격이 온다 — 거래소를 넘기기 전에 그 자리를 다시 묻는다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, RATE_LIMITED, PRICED])
        q = await b.get_quote("AAPL")
        assert q.price == 180.25
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_does_not_retry_a_non_rate_limit_reject(self, monkeypatch):
        """권한 없음 같은 거절은 답이 같다 — 다시 묻지 않는다(한도만 더 먹는다)."""
        _no_sleep(monkeypatch)
        b = _broker([NO_PERMISSION])
        q = await b.get_quote("AAPL")
        assert q.price == 0.0
        # 거래소 셋을 한 번씩만 — 재시도 0회 (종전과 같은 호출 수)
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_unblocked_call_is_one_request(self):
        """막히지 않은 회는 호출 1회 — 느려지지 않는다."""
        b = _broker([PRICED])
        q = await b.get_quote("AAPL")
        assert q.price == 180.25
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_blocked_to_the_end_keeps_the_previous_answer(self, monkeypatch):
        """끝까지 막힌 회는 ★종전과 같은 값★ 이고 예외를 올리지 않는다.

        여기서 예외를 올리면 `_order_price`·`get_orderbook` 이 종전과 다르게
        터진다 — 실자금 주문 경로다. 그래서 0.0 을 그대로 둔다(§178 로그는 남긴다).
        """
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED])
        q = await b.get_quote("AAPL")
        assert q.price == 0.0
        assert q.code == "AAPL"
        # 거래소 셋 × 재시도 셋
        assert b.client.get.await_count == 9

    @pytest.mark.asyncio
    async def test_logs_the_broker_reason_when_it_gives_up(self, monkeypatch, caplog):
        """$0.00 은 가격이 아니라 ‹못 물어봤다› 다 — 사유를 로그에 남긴다."""
        _no_sleep(monkeypatch)
        b = _broker([NO_PERMISSION])
        with caplog.at_level("WARNING"):
            await b.get_quote("AAPL")
        assert "해외주식 서비스 신청이 되어있지 않습니다." in caplog.text

    @pytest.mark.asyncio
    async def test_success_with_empty_output_logs_nothing(self, caplog):
        """rt_cd=0 인데 값이 비면 거절이 아니다 — 사유를 지어내지 않는다."""
        b = _broker([NOT_ON_THIS_EXCD])
        with caplog.at_level("WARNING"):
            q = await b.get_quote("ZZZZ")
        assert q.price == 0.0
        assert "시세 조회 실패" not in caplog.text


class TestOverseasQuoteRequestIsUnchanged:
    @pytest.mark.asyncio
    async def test_url_tr_id_and_params_are_identical(self):
        """주소·tr_id·파라미터가 0글자 안 바뀐다."""
        b = _broker([PRICED])
        await b.get_quote("aapl")
        args, kwargs = b.client.get.await_args
        url = args[0] if args else kwargs["url"]
        assert url == f"{MOCK_URL}/uapi/overseas-price/v1/quotations/price"
        assert kwargs["headers"]["tr_id"] == "HHDFS00000300"
        assert kwargs["params"] == {"AUTH": "", "EXCD": "NAS", "SYMB": "AAPL"}

    @pytest.mark.asyncio
    async def test_custtype_is_still_personal(self):
        """종전에는 `custtype: P` 를 덮어썼다 — `_headers()` 가 이미 같은 값을 담는다."""
        b = _broker([PRICED])
        await b.get_quote("AAPL")
        _args, kwargs = b.client.get.await_args
        assert kwargs["headers"]["custtype"] == "P"

    @pytest.mark.asyncio
    async def test_real_account_uses_the_real_domain(self):
        b = _broker([PRICED], is_mock=False)
        await b.get_quote("AAPL")
        args, kwargs = b.client.get.await_args
        url = args[0] if args else kwargs["url"]
        assert url.startswith(BASE_URL)

    @pytest.mark.asyncio
    async def test_exchange_fallback_order_is_unchanged(self, monkeypatch):
        """NAS → NYS → AMS 순서와 캐시가 종전 그대로다."""
        _no_sleep(monkeypatch)
        b = _broker([NOT_ON_THIS_EXCD, NOT_ON_THIS_EXCD, PRICED])
        q = await b.get_quote("AMEXSYM")
        assert q.price == 180.25
        excds = [c.kwargs["params"]["EXCD"] for c in b.client.get.await_args_list]
        assert excds == ["NAS", "NYS", "AMS"]
        assert b._excd_cache["AMEXSYM"] == "AMS"

    @pytest.mark.asyncio
    async def test_cached_exchange_is_asked_alone(self):
        """한 번 찾은 거래소는 다음 회에 호출 1회다 — 종전과 같다."""
        b = _broker([PRICED])
        b._excd_cache["AAPL"] = "NYS"
        await b.get_quote("AAPL")
        assert b.client.get.await_count == 1
        _args, kwargs = b.client.get.await_args
        assert kwargs["params"]["EXCD"] == "NYS"


class TestWhatTheCustomerGetsBack:
    @pytest.mark.asyncio
    async def test_market_order_price_survives_a_rate_limit(self, monkeypatch):
        """시장가 에뮬레이션이 「가격 조회 실패 — 주문 불가」 로 죽지 않는다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, PRICED])
        px = await b._order_price("AAPL", 0.0, "buy")
        assert px == round(180.25 * 1.05, 2)

    @pytest.mark.asyncio
    async def test_orderbook_survives_a_rate_limit(self, monkeypatch):
        """해외 호가는 시세로 대체된다 — 그 자리도 같이 산다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, PRICED])
        ob = await b.get_orderbook("AAPL")
        assert ob["asks"] == [{"price": 180.25, "qty": 0}]

    @pytest.mark.asyncio
    async def test_order_path_still_refuses_when_price_is_unknown(self, monkeypatch):
        """끝까지 모르는 회의 주문 거절은 ★종전과 한 글자도 같다★."""
        _no_sleep(monkeypatch)
        b = _broker([NO_PERMISSION])
        px = await b._order_price("AAPL", 0.0, "buy")
        assert px == 0.0

    @pytest.mark.asyncio
    async def test_given_price_never_asks_the_broker(self):
        """지정가 주문은 시세를 0회 묻는다 — 종전 그대로."""
        b = _broker([PRICED])
        px = await b._order_price("AAPL", 123.456, "buy")
        assert px == 123.46
        assert b.client.get.await_count == 0


class TestNoInquiryIsLeftWithoutTheRetryInThisFile:
    def test_overseas_adapter_has_no_bare_client_get(self):
        """이 파일에 ★재시도 없는 조회가 0곳★ 임을 지킨다 — 새로 생기면 빨강이다."""
        from pathlib import Path
        import app.adapters.kis_overseas_broker as mod

        src = Path(mod.__file__).read_text(encoding="utf-8")
        code = [ln for ln in src.splitlines() if "self.client.get(" in ln]
        assert code == [], f"재시도 한 벌을 안 쓰는 조회가 남았다: {code}"
