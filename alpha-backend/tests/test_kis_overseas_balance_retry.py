"""KisOverseasBroker 잔고·보유 — 「초당 거래건수」 거절에 다시 묻는가.

★왜 냈나(2026-10-04)★ 국내(`HantuBroker.get_balance`·`get_holdings`)는 운영
KIS 점검이 두 번 다 같은 자리에서 넘어진 뒤 재시도를 얻었다
(`.ai-team/KIS_VERIFY.md` 2026-09-21·09-28 · `a370610e0`·`bc3e95473`).
그런데 **해외주식 어댑터는 그 한 벌을 상속만 하고 제 TR(TTTS3012R/VTTS3012R)을
재시도 0회로 두고 있었다** — `self.client.get` 을 한 번 던지고 끝이었다.

★그 한 번이 빗나가면 무슨 일이 났나★ 거절 본문에는 `output1`·`output2` 가 없다.
  · 잔고 → `f(...)` 가 전부 0.0 → **총자산·예수금·평가손익이 모두 0달러**
  · 보유 → `output1` 없음 → **미국주식 종목 줄이 0줄**
미국주식 인스턴스를 돌리는 고객은 그 화면을 「살 돈이 없다」로 읽는다. 그리고
그 거절은 ★잠깐 기다렸다 다시 물으면 그대로 성공하는 거절★ 이다.

★끝까지 막힌 회(§178)★ 보유는 종전처럼 `[]` 다 — 보유를 지어내지 않는다.
잔고는 2026-10-04 부터 **사유를 올린다**(「0달러」로 말하지 않는다 —
`rt_cd` 검사 · 그 약속은 `test_kis_overseas_balance_rtcd.py` 가 센다).
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.hantu_broker import BASE_URL
from app.adapters.kis_overseas_broker import KisOverseasBroker


RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
BALANCED = {"rt_cd": "0",
            "output1": [{"ovrs_pdno": "AAPL", "ovrs_item_name": "APPLE",
                         "ovrs_cblc_qty": "10", "pchs_avg_pric": "150.5",
                         "now_pric2": "180.25", "frcr_evlu_pfls_amt": "297.5"}],
            "output2": {"tot_asst_amt": "12345.67", "frcr_dncl_amt_2": "2000.5",
                        "evlu_amt_smtl": "10345.17", "ovrs_tot_pfls": "297.5",
                        "tot_pftrt": "2.47"}}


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


class TestOverseasBalanceRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_returns_the_real_balance(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객은 0달러 대신 제 잔고를 본다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, BALANCED])
        bal = await b.get_balance()
        assert bal.total_asset == 12345.67
        assert bal.available_cash == 2000.5
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_text_fallback_also_retries(self, monkeypatch):
        """msg_cd 없이 문구만 와도 알아본다 — 운영에서 받은 모양이 이쪽이다."""
        _no_sleep(monkeypatch)
        b = _broker([
            {"rt_cd": "1", "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."},
            BALANCED,
        ])
        assert (await b.get_balance()).total_asset == 12345.67
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_asks_three_times_then_says_why(self, monkeypatch):
        """★계속 막히면 세 번까지 묻고, 그래도 막히면 사유를 올린다★

        2026-10-04 까지 이 갈래는 **0달러**였다 — 이제는 `rt_cd` 검사가
        사유를 올린다(§178 · `test_kis_overseas_balance_rtcd.py` 가 그 약속을 센다).
        세 번 묻는 것은 이 조각이 세운 그대로다.
        """
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED])
        with pytest.raises(RuntimeError):
            await b.get_balance()
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """★rate-limit 이 아닌 거절은 다시 묻지 않는다★ 답이 같고 한도만 더 먹는다."""
        _no_sleep(monkeypatch)
        b = _broker([{"rt_cd": "1", "msg_cd": "40580000",
                      "msg1": "조회할 자료가 없습니다."}])
        with pytest.raises(RuntimeError):
            await b.get_balance()
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 종전과 한 번도 다르지 않다 — 호출 1회."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        assert (await b.get_balance()).total_asset == 12345.67
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """보내는 요청은 0글자 바뀌지 않았다 — 주소·tr_id·파라미터 그대로."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        await b.get_balance()
        args, kwargs = b.client.get.await_args
        url = args[0] if args else kwargs.get("url")
        assert url.endswith("/uapi/overseas-stock/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTTS3012R"
        assert "tr_cont" not in kwargs["headers"]  # 연속조회를 쓰지 않는 자리다
        p = kwargs["params"]
        assert p["CANO"] == "12345678" and p["ACNT_PRDT_CD"] == "01"
        assert p["OVRS_EXCG_CD"] == "NASD" and p["TR_CRCY_CD"] == "USD"
        assert p["CTX_AREA_FK200"] == "" and p["CTX_AREA_NK200"] == ""

    @pytest.mark.asyncio
    async def test_real_mode_tr_id_on_every_retry(self, monkeypatch):
        """실전 TR 은 TTTS3012R 이다 — 재시도가 그걸 바꾸지 않는다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, BALANCED], is_mock=False)
        b.base = BASE_URL
        await b.get_balance()
        for call in b.client.get.await_args_list:
            assert call.kwargs["headers"]["tr_id"] == "TTTS3012R"


class TestOverseasHoldingsRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_returns_the_rows(self, monkeypatch):
        """한 번 막히고 두 번째에 열리면 — 고객 계좌 화면에 종목 줄이 선다."""
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED, BALANCED])
        rows = await b.get_holdings()
        assert len(rows) == 1
        assert rows[0]["symbol"] == "AAPL" and rows[0]["code"] == "AAPL"
        assert rows[0]["quantity"] == 10
        assert b.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_persistent_rate_limit_returns_none_not_empty(self, monkeypatch):
        """★계속 막히면 `None`(판단 불가)이다 — `[]`(미보유 확정)가 아니다★

        2026-10-04 이전에는 `[]` 였다. 그 `[]` 는 고객 계좌 화면에서 「종목 0줄」로
        그려지고, `get_holding_qty` 에서는 「보유 0주 확정」으로 읽혔다(§178).
        보유를 지어내지 않는 것은 그대로다 — 말하는 방식만 정직해졌다.
        """
        _no_sleep(monkeypatch)
        b = _broker([RATE_LIMITED])
        assert await b.get_holdings() is None
        assert b.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_retried(self, monkeypatch):
        """rate-limit 이 아닌 거절은 ★곧바로★ `None` 이다 — 느려지면 안 된다."""
        _no_sleep(monkeypatch)
        b = _broker([{"rt_cd": "1", "msg_cd": "40580000",
                      "msg1": "조회할 자료가 없습니다."}])
        assert await b.get_holdings() is None
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_success_on_first_try_asks_once(self, monkeypatch):
        """막히지 않은 회는 호출 1회 — 종전과 같다."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        assert len(await b.get_holdings()) == 1
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self, monkeypatch):
        """잔고와 같은 TR·같은 파라미터를 그대로 보낸다."""
        _no_sleep(monkeypatch)
        b = _broker([BALANCED])
        await b.get_holdings()
        args, kwargs = b.client.get.await_args
        url = args[0] if args else kwargs.get("url")
        assert url.endswith("/uapi/overseas-stock/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTTS3012R"
        assert kwargs["params"]["OVRS_EXCG_CD"] == "NASD"
