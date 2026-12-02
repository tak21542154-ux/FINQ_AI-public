"""키움 시세가 ★실패를 「현재가 0원」 으로 조용히 말하던★ 자리를 못 박는다 (§178).

★왜 이 시험이 있는가★ 예약매매 엔진은 현재가가 0 이면 그 회차 점검을 통째로
건너뛰고(`_get_current_price` → `current_price <= 0`) 고객 화면에 「시세를
가져오지 못해 이번 점검을 건너뛰었습니다.」 한 줄을 찍는다. 종전 키움 어댑터는
⑴ HTTP 가 200 이 아니면 호가로 폴백하고 그 호가도 비면 0원을, ⑵ 키움이 **거절도
HTTP 200 으로 주는** 규약 때문에 200 + `return_code` 에러에서도 0원을 돌려줬고,
어느 쪽도 **사유를 한 글자도 남기지 않았다.**
"""
import asyncio

import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.broker_base import StockQuote
from app.adapters.kiwoom_broker import KiwoomBroker
from app.engine import scheduled_strategy_engine as eng


def _broker(res):
    b = KiwoomBroker(is_mock=False)
    b.token = "tok"
    b.client = AsyncMock()
    b.client.post = AsyncMock(return_value=res)
    return b


def _res(status, body):
    r = MagicMock()
    r.status_code = status
    if isinstance(body, Exception):
        r.json.side_effect = body
    else:
        r.json.return_value = body
    return r


# ─── 200 인데 거절인 회 (키움은 거절도 200 으로 준다) ──────────────────
class TestKiwoomQuote200Reject:
    @pytest.mark.asyncio
    async def test_return_code_에러는_0원이_아니라_사유다(self):
        b = _broker(_res(200, {"return_code": 3, "return_msg": "종목코드 오류입니다"}))
        with pytest.raises(RuntimeError) as e:
            await b.get_quote("00593")
        assert "종목코드 오류입니다" in str(e.value)
        assert "return_code=3" in str(e.value)

    @pytest.mark.asyncio
    async def test_사유_문구가_없으면_사유_미상이라고만_말한다(self):
        b = _broker(_res(200, {"return_code": "9"}))
        with pytest.raises(RuntimeError) as e:
            await b.get_quote("005930")
        assert "사유 미상" in str(e.value)

    @pytest.mark.asyncio
    async def test_현재가_칸이_없으면_실패다(self):
        """0원은 어떤 종목의 현재가도 아니다 — 보유 수량의 0 과 다르다."""
        b = _broker(_res(200, {"return_code": 0, "stk_nm": "삼성전자"}))
        with pytest.raises(RuntimeError) as e:
            await b.get_quote("005930")
        assert "cur_pr" in str(e.value)

    @pytest.mark.asyncio
    async def test_본문이_JSON_이_아니면_실패다(self):
        b = _broker(_res(200, ValueError("not json")))
        with pytest.raises(RuntimeError) as e:
            await b.get_quote("005930")
        assert "키움 시세 조회 실패" in str(e.value)


# ─── 멀쩡한 회는 ★종전과 같은 값★ 이다 ─────────────────────────────────
class TestKiwoomQuoteUnchanged:
    @pytest.mark.asyncio
    async def test_성공은_종전과_같은_값이고_호출_1회다(self):
        b = _broker(_res(200, {
            "return_code": 0, "stk_nm": "삼성전자", "cur_pr": 75000,
            "pred_pre": 1000, "flu_rt": 1.35, "trde_qty": 5000000,
            "opn_pr": 74000, "hgh_pr": 76000, "low_pr": 73500,
        }))
        q = await b.get_quote("005930")
        assert isinstance(q, StockQuote)
        assert (q.code, q.name, q.price) == ("005930", "삼성전자", 75000.0)
        assert (q.change, q.change_rate, q.volume) == (1000.0, 1.35, 5000000)
        assert (q.open_price, q.high, q.low) == (74000.0, 76000.0, 73500.0)
        assert b.client.post.await_count == 1

    @pytest.mark.asyncio
    async def test_return_code_칸이_없는_회도_종전처럼_값을_준다(self):
        """칸이 없으면 없다고만 본다 — 「0 이었다」 고 지어내지 않는다(§178)."""
        b = _broker(_res(200, {"cur_pr": 75000}))
        assert (await b.get_quote("005930")).price == 75000.0

    @pytest.mark.asyncio
    async def test_문자열_금액도_읽는다(self):
        """종전 `int("75,000")` 은 ValueError 를 날려 고객 화면에 파이썬 오류가
        적힐 자리였다."""
        b = _broker(_res(200, {"return_code": "0", "cur_pr": "75,000",
                               "trde_qty": "5,000,000"}))
        q = await b.get_quote("005930")
        assert q.price == 75000.0
        assert q.volume == 5000000

    @pytest.mark.asyncio
    async def test_모의는_HTTP_를_치지_않는다(self):
        b = KiwoomBroker(is_mock=True)
        b.client = AsyncMock()
        q = await b.get_quote("005930")
        assert q.price == 50000
        assert b.client.post.await_count == 0


# ─── 200 이 아닌 회 — 호가 폴백은 ★종전과 같다★ ───────────────────────
class TestKiwoomQuoteFallback:
    @pytest.mark.asyncio
    async def test_호가가_값을_주면_종전처럼_그_값을_쓴다(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=[
            _res(500, {}),                       # 시세 거절
            _res(200, {"ask1": 75100, "ask1_qty": 10}),  # 호가는 열렸다
        ])
        q = await b.get_quote("005930")
        assert q.price == 75100.0

    @pytest.mark.asyncio
    async def test_호가도_비면_0원이_아니라_사유다(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=[
            _res(401, {"return_msg": "토큰이 만료되었습니다"}),
            _res(401, {}),
        ])
        with pytest.raises(RuntimeError) as e:
            await b.get_quote("005930")
        assert "토큰이 만료되었습니다" in str(e.value)
        assert "HTTP 401" in str(e.value)

    @pytest.mark.asyncio
    async def test_호가_조회가_터져도_원래_거절을_말한다(self):
        b = KiwoomBroker(is_mock=False)
        b.token = "tok"
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=[
            _res(502, ValueError("html")),
            RuntimeError("연결 끊김"),
        ])
        with pytest.raises(RuntimeError) as e:
            await b.get_quote("005930")
        assert "HTTP 502" in str(e.value)


# ─── 실자금 주문 경로는 이 메서드를 부르지 않는다 ─────────────────────
class TestLiveOrderUntouched:
    @pytest.mark.asyncio
    async def test_주문은_시세를_묻지_않는다(self):
        b = _broker(_res(200, {"order_no": "ORD1", "filled_qty": 1,
                               "filled_price": 75000}))
        for fn in (b.buy, b.sell):
            b.client.post.reset_mock()
            r = await fn("005930", 1, 75000.0)
            assert r.success is True
            assert b.client.post.await_count == 1, "주문이 시세를 더 물었다"


# ─── 엔진이 그 사유를 고객에게 올려 보낸다 ────────────────────────────
class _Raising:
    def __init__(self, exc):
        self._exc = exc

    async def get_quote(self, code):
        raise self._exc


class TestEnginePriceReason:
    @pytest.mark.asyncio
    async def test_사유를_error_out_에_담는다(self):
        err: dict = {}
        price = await eng._get_current_price(
            _Raising(RuntimeError("키움 시세 조회 실패 — 종목코드 오류입니다")),
            "stock", "00593", err)
        assert price is None, "돌려주는 값은 종전과 같아야 한다"
        assert err["reason"] == "키움 시세 조회 실패 — 종목코드 오류입니다"

    @pytest.mark.asyncio
    async def test_사유_문구가_빈_예외는_타입_이름으로_떨어진다(self):
        err: dict = {}
        await eng._get_current_price(_Raising(TimeoutError()), "stock", "005930", err)
        assert err["reason"] == "TimeoutError"

    @pytest.mark.asyncio
    async def test_error_out_없이도_종전처럼_돈다(self):
        """기본값 None — 지금까지의 호출부는 한 줄도 바뀌지 않는다."""
        assert await eng._get_current_price(
            _Raising(RuntimeError("x")), "stock", "005930") is None

    @pytest.mark.asyncio
    async def test_성공한_회는_사유를_담지_않는다(self):
        class _Ok:
            async def get_quote(self, code):
                return StockQuote(code=code, price=75000.0)

        err: dict = {}
        assert await eng._get_current_price(_Ok(), "stock", "005930", err) == 75000.0
        assert err == {}

    def test_점검_기록이_그_사유를_적는다(self):
        """`_evaluate_one` 의 시세 실패 갈래가 사유를 붙여 쓰는가 — 종전 문장은
        사유가 없을 때 ★글자 하나까지 그대로★ 남아야 한다(throttle 이 문장을 비교한다)."""
        import inspect

        src = inspect.getsource(eng._evaluate_one)
        assert '"시세를 가져오지 못해 이번 점검을 건너뛰었습니다."' in src
        assert "증권사가 알려 온 사유" in src
        assert "_price_error.get(\"reason\")" in src
        # ★사유가 없는 회의 문장은 글자 하나까지 종전과 같아야 한다★ 그리고 그
        #   리터럴은 `_record_check(` 호출 안에 남아야 한다 — 형제 시험
        #   (`test_scheduled_standing_state_note_throttle`)이 호출부를 AST 로 세어
        #   「이 갈래가 사라졌다 / throttle 이 빠졌다」 를 잡는다.
        i = src.index("시세를 가져오지 못해 이번 점검을 건너뛰었습니다.")
        assert "throttle_sec=300" in src[i:i + 300]
