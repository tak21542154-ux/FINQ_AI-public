"""KisOverseasBroker.get_balance — 조회 실패를 「0달러」로 말하지 않는가(§178).

★왜 냈나(2026-10-04 · 근거는 전부 소스다)★
`KisOverseasBroker.get_balance` 는 `rt_cd` 를 **0번 보고** 있었다. KIS 는 실패도
HTTP 200 으로 주고, 거절 본문에는 `output2` 가 없다 → 후보키 읽기 `f(...)` 가 전부
`0.0` → **총자산·예수금·평가손익이 모두 0달러**. 미국주식 인스턴스를 돌리는 고객은
그 화면을 「살 돈이 없다」로 읽는다.

국내 `HantuBroker.get_balance` 는 2026-08-24 에 **같은 거짓말**을 고친 자리다 —
예수금 4억 6,455만원 계좌가 「0원」으로 보고된 실측이 근거였고, 고침은
`rt_cd != '0' → RuntimeError` 다. 해외는 그 검사를 상속받지 못한 채 남아 있었다.

★부르는 자리는 이 예외를 이미 받는다★ 국내가 2026-08-24 부터 같은 예외를 올리고
있어서다 :: `/api/instances/{id}/balance` 는 `open_orders_error_reason` 으로
**빈 상태+사유**를 내고(`instances.py`), `instance_sync_engine._fetch_balance` 는
사유별 간격을 두고 물러나며, `instance_manager` 의 요약·검증도 `except` 로 감싸 있다.

★재시도는 이 파일이 세지 않는다★ 「초당 거래건수」 거절에 세 번까지 되묻는 약속은
`test_kis_overseas_balance_retry.py` 가 센다. 여기서 세는 것은 **끝내 막힌 회에
무슨 말을 하는가** 하나다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.kis_overseas_broker import KisOverseasBroker


OK_WITH_ROWS = {"rt_cd": "0",
                "output2": {"tot_asst_amt": "12345.67", "frcr_dncl_amt_2": "2000.5",
                            "evlu_amt_smtl": "10345.17", "ovrs_tot_pfls": "297.5",
                            "tot_pftrt": "2.47"}}


def _no_sleep(monkeypatch):
    import asyncio as _a

    async def _instant(_sec):
        return None

    monkeypatch.setattr(_a, "sleep", _instant)


def _broker(payload, *, is_mock=True):
    import time as _t

    b = KisOverseasBroker(is_mock=is_mock)
    b.token = "tok"
    b.token_expires_at = _t.time() + 86400
    b.app_key = b.app_secret = "x"
    b.account_no = "1234567801"

    async def _get(*_a, **_kw):
        resp = MagicMock()
        resp.headers = {}
        resp.json.return_value = payload
        return resp

    b.client = AsyncMock()
    b.client.get = AsyncMock(side_effect=_get)
    return b


class TestOverseasBalanceTellsWhyInsteadOfZero:
    @pytest.mark.asyncio
    async def test_account_error_raises_instead_of_zero_dollars(self, monkeypatch):
        """★계좌번호 오류에서 0달러를 내지 않는다★ 고객 화면은 사유를 받는다."""
        _no_sleep(monkeypatch)
        b = _broker({"rt_cd": "1", "msg_cd": "40910000",
                     "msg1": "계좌번호가 유효하지 않습니다."})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "계좌번호가 유효하지 않습니다" in str(ei.value)

    @pytest.mark.asyncio
    async def test_reason_text_carries_rt_cd(self, monkeypatch):
        """사유에 `rt_cd` 를 함께 싣는다 — 국내와 같은 모양이다."""
        _no_sleep(monkeypatch)
        b = _broker({"rt_cd": "1", "msg1": "해외주식 거래 권한이 없습니다."})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        msg = str(ei.value)
        assert "KIS 해외주식 잔고 조회 실패" in msg
        assert "rt_cd=1" in msg

    @pytest.mark.asyncio
    async def test_missing_rt_cd_is_not_read_as_success(self, monkeypatch):
        """★`rt_cd` 가 아예 없는 답을 «성공» 으로 읽지 않는다★ 모양을 모르면 모른다고 한다."""
        _no_sleep(monkeypatch)
        b = _broker({"msg1": "알 수 없는 응답"})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "응답에 없음" in str(ei.value)

    @pytest.mark.asyncio
    async def test_reason_is_filled_in_when_broker_sent_none(self, monkeypatch):
        """사유 문구가 없으면 「사유 미상」이라고 적는다 — 빈 문장을 내지 않는다."""
        _no_sleep(monkeypatch)
        b = _broker({"rt_cd": "1"})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "사유 미상" in str(ei.value)

    @pytest.mark.asyncio
    async def test_success_with_rows_is_unchanged(self, monkeypatch):
        """성공한 회는 한 글자도 바뀌지 않았다 — 같은 숫자가 같은 칸에 온다."""
        _no_sleep(monkeypatch)
        b = _broker(OK_WITH_ROWS)
        bal = await b.get_balance()
        assert bal.total_asset == 12345.67
        assert bal.available_cash == 2000.5
        assert bal.stock_value == 10345.17
        assert bal.total_pnl == 297.5
        assert bal.pnl_rate == 2.47

    @pytest.mark.asyncio
    async def test_success_with_no_rows_is_still_zero(self, monkeypatch):
        """★rt_cd='0' 인데 행이 없으면 0달러가 맞다★ 「조회 성공 + 잔고 행 없음」이다."""
        _no_sleep(monkeypatch)
        b = _broker({"rt_cd": "0", "output1": [], "output2": []})
        bal = await b.get_balance()
        assert bal.total_asset == 0.0 and bal.available_cash == 0.0

    @pytest.mark.asyncio
    async def test_success_with_list_output2_still_read(self, monkeypatch):
        """`output2` 가 리스트로 오는 배포에서도 종전처럼 첫 행을 읽는다."""
        _no_sleep(monkeypatch)
        b = _broker({"rt_cd": "0", "output2": [{"tot_asst_amt": "900.0"}]})
        assert (await b.get_balance()).total_asset == 900.0

    @pytest.mark.asyncio
    async def test_holdings_rejection_is_none(self, monkeypatch):
        """★보유 목록도 거절을 `None`(판단 불가)으로 말한다★ 종전에는 `[]` 였다.

        `d9a572f03`(이 파일이 난 조각)은 잔고만 고치고 보유를 일부러 떼어 놓았다 —
        `[]`→`None` 은 `get_holding_qty` 등 호출부 전수 점검이 필요한 별건이었다.
        그 점검을 마치고 같은 날 닫았다(호출부는 셋 다 `None` 을 이미 받는다).
        """
        _no_sleep(monkeypatch)
        b = _broker({"rt_cd": "1", "msg_cd": "40910000", "msg1": "계좌번호 오류"})
        assert await b.get_holdings() is None
