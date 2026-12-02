"""DB금융투자 잔고 조회 — ★실패를 「0원」 으로 말하지 않는다(§178)★

조각 `db_broker.get_balance` (BACKLOG ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊁ 별건 · 2026-10-04)

종전에는 `res.json()` 을 ★`status_code` 도 `rt_cd` 도 보지 않고★ 읽어
`data.get("output2", [{}])[0]` 로 떨어뜨렸다 — KIS 규약(`TTTC3320R`)이라 거절
본문에는 `output2` 가 아예 없고, 그 회가 ★총자산·예수금·주식평가·평가손익 모두
0원★ 이 되었다. 고객은 그것을 「살 돈이 없다」로 읽는다.

한투가 2026-08-24 에(예수금 4억 6,455만원 계좌가 「0원」으로 보고된 실측) ·
키움이 `1600374f5` · LS 가 `189173d69` · Alpaca 가 `d7d3a387e` 에 닫은 같은 자리다.

여기서 다시 세는 것 ::
  · 성공한 회의 숫자는 ★한 자도 안 바뀐다★
  · HTTP ≠ 200 · JSON 아닌 본문 · `rt_cd != "0"` · 요약 블록 없음 · 금액 칸이
    숫자가 아닌 회 → ★전부 RuntimeError★ (0원이 아니다)
  · 사유 메시지에 ★계좌 금액이 섞이지 않는다★ (사유는 고객 화면에 그대로 적힌다)
  · ★보내는 요청은 0글자 안 바뀐다★ (주소·tr_id·파라미터 · 호출 1회)
  · ★0 이 맞는 답인 회는 0 그대로다★ (rt_cd 0 + 블록 있음 + 칸이 빈 회)
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.db_broker import DBBroker


def _broker() -> DBBroker:
    b = DBBroker()
    b.token = "tok"
    b.app_key = "ak"
    b.app_secret = "as"
    b.account_no = "1234567801"
    return b


def _resp(status=200, body=None, raise_json=False):
    m = MagicMock()
    m.status_code = status
    if raise_json:
        m.json.side_effect = ValueError("not json")
    else:
        m.json.return_value = body
    return m


def _ok_body(**over):
    out = {
        "tot_evlu_amt": "10000000",
        "dnca_tot_amt": "5000000",
        "scts_evlu_amt": "5000000",
        "evlu_pfls_smtl_amt": "200000",
    }
    out.update(over)
    return {"rt_cd": "0", "msg1": "정상처리 되었습니다.", "output2": [out]}


# ═══════════════════════════════════════════════════════════════
# 1. 성공한 회 — 숫자가 한 자도 안 바뀐다
# ═══════════════════════════════════════════════════════════════

class TestDBBalanceSuccessUnchanged:
    @pytest.mark.asyncio
    async def test_success_numbers_unchanged(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body=_ok_body()))
        bal = await b.get_balance()
        assert bal.total_asset == 10_000_000.0
        assert bal.available_cash == 5_000_000.0
        assert bal.stock_value == 5_000_000.0
        assert bal.total_pnl == 200_000.0
        assert bal.pnl_rate == 0.0

    @pytest.mark.asyncio
    async def test_success_calls_once(self):
        """★재시도를 얹은 조각이 아니다★ 성공한 회는 종전과 같이 호출 1회."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body=_ok_body()))
        await b.get_balance()
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_unchanged(self):
        """★보내는 요청은 0글자 안 바뀐다★ 주소·tr_id·파라미터 그대로."""
        b = _broker()
        captured = {}

        async def capture(url, **kw):
            captured["url"] = url
            captured["headers"] = kw.get("headers", {})
            captured["params"] = kw.get("params", {})
            return _resp(body=_ok_body())

        b.client = AsyncMock()
        b.client.get = capture
        await b.get_balance()
        assert captured["url"].endswith(
            "/uapi/domestic-stock/v1/trading/inquire-balance")
        assert captured["headers"]["tr_id"] == "VTTS3320R"  # 기본 is_mock=True
        assert captured["params"] == {
            "CANO": "12345678", "ACNT_PRDT_CD": "01", "INQR_DVSN": "02"}

    @pytest.mark.asyncio
    async def test_request_tr_id_real(self):
        b = DBBroker(is_mock=False)
        b.token = "tok"
        b.account_no = "1234567801"
        captured = {}

        async def capture(url, **kw):
            captured["headers"] = kw.get("headers", {})
            return _resp(body=_ok_body())

        b.client = AsyncMock()
        b.client.get = capture
        await b.get_balance()
        assert captured["headers"]["tr_id"] == "TTTC3320R"

    @pytest.mark.asyncio
    async def test_zero_is_kept_when_truly_zero(self):
        """★0 이 맞는 답인 회는 0 그대로다★ rt_cd 0 + 블록 있음 + 칸이 빈 회."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(
            return_value=_resp(body={"rt_cd": "0", "output2": [{}]}))
        bal = await b.get_balance()
        assert bal.total_asset == 0.0
        assert bal.available_cash == 0.0

    @pytest.mark.asyncio
    async def test_rt_cd_numeric_zero_is_success(self):
        """`rt_cd` 가 숫자 0 으로 와도 성공이다(`str()` 로 비교한다)."""
        b = _broker()
        body = _ok_body()
        body["rt_cd"] = 0
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body=body))
        bal = await b.get_balance()
        assert bal.total_asset == 10_000_000.0


# ═══════════════════════════════════════════════════════════════
# 2. 실패한 회 — 「0원」 이 아니다
# ═══════════════════════════════════════════════════════════════

class TestDBBalanceFailureIsNotZero:
    @pytest.mark.asyncio
    async def test_http_401_raises(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(
            status=401, body={"msg1": "유효하지 않은 token 입니다."}))
        # ★`Exception` 으로 넓혔다 — 이 시험이 세는 것은 ⟪증권사가 한 말을 그대로
        #   싣는가⟫ 이고 갈래(401·403 ⇒ `BrokerAuthError`)는
        #   `test_db_balance_auth_reject.py` 가 센다. 문구 잣대는 0글자 안 바꿨다.
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        msg = str(ei.value)
        assert "유효하지 않은 token" in msg
        assert "401" in msg

    @pytest.mark.asyncio
    async def test_http_500_without_msg_raises(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(status=500, body={}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "사유 미상" in str(ei.value)
        assert "500" in str(ei.value)

    @pytest.mark.asyncio
    async def test_non_json_body_raises(self):
        """502 HTML 처럼 본문이 JSON 이 아닌 회도 0원이 아니다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(status=502, raise_json=True))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "502" in str(ei.value)

    @pytest.mark.asyncio
    async def test_status_code_missing_raises(self):
        """응답에 `status_code` 가 없으면 「200 이었다」 고 지어내지 않는다."""
        b = _broker()
        res = MagicMock()
        del res.status_code
        res.json.return_value = _ok_body()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=res)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "응답에 없음" in str(ei.value)

    @pytest.mark.asyncio
    async def test_rt_cd_rejected_raises(self):
        """★거절 본문에는 `output2` 가 없다 — 종전에는 그것이 0원이었다★"""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body={
            "rt_cd": "1", "msg_cd": "40910000",
            "msg1": "계좌번호가 올바르지 않습니다.",
        }))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        msg = str(ei.value)
        assert "계좌번호가 올바르지 않습니다." in msg
        assert "rt_cd" in msg

    @pytest.mark.asyncio
    async def test_rt_cd_missing_raises(self):
        """`rt_cd` 가 없는 답을 성공으로 읽지 않는다 — `get_holdings` 와 같은 못."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body={
            "output2": [{"tot_evlu_amt": "10000000"}]}))
        with pytest.raises(RuntimeError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_rate_limited_raises(self):
        """운영 KIS 가 두 번 낸 그 거절(초당 거래건수)도 0원이 아니다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body={
            "rt_cd": "1", "msg_cd": "EGW00201",
            "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다.",
        }))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "초당 거래건수" in str(ei.value)

    @pytest.mark.asyncio
    async def test_output2_not_a_list_raises(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body={
            "rt_cd": "0", "output2": {"tot_evlu_amt": "1"}}))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "output2" in str(ei.value)

    @pytest.mark.asyncio
    async def test_output2_row_not_a_dict_raises(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body={
            "rt_cd": "0", "output2": ["10000000"]}))
        with pytest.raises(RuntimeError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_body_not_a_dict_raises(self):
        """본문이 list 로 온 회 — 빈 dict 로 떨어뜨려 0원을 만들지 않는다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body=["nope"]))
        with pytest.raises(RuntimeError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_non_numeric_amount_raises(self):
        """200 + rt_cd 0 + 블록 있음인데 금액 칸이 숫자가 아니다 — 0 으로 넘겨짚지 않는다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(
            return_value=_resp(body=_ok_body(tot_evlu_amt="해당사항없음")))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert "숫자로 읽지 못했습니다" in str(ei.value)

    @pytest.mark.asyncio
    async def test_none_amount_raises(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(body=_ok_body(dnca_tot_amt=None)))
        with pytest.raises(RuntimeError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_network_error_propagates(self):
        """네트워크 예외는 ★종전대로 올려 보낸다★ — 라우트가 사유로 적는다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=TimeoutError("timed out"))
        with pytest.raises(TimeoutError):
            await b.get_balance()


# ═══════════════════════════════════════════════════════════════
# 3. 사유 메시지에 계좌 금액이 섞이지 않는다
#    (사유는 `open_orders_error_reason` 을 거쳐 고객 화면에 그대로 적힌다)
# ═══════════════════════════════════════════════════════════════

class TestDBBalanceReasonHasNoAccountNumbers:
    @pytest.mark.asyncio
    async def test_reason_excludes_amounts_on_http_error(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(status=403, body={
            "msg1": "권한이 없습니다.",
            "output2": [{"tot_evlu_amt": "987654321",
                         "dnca_tot_amt": "123456789"}],
        }))
        with pytest.raises(Exception) as ei:   # 403 ⇒ `BrokerAuthError`(갈래는 별 파일)
            await b.get_balance()
        msg = str(ei.value)
        assert "987654321" not in msg
        assert "123456789" not in msg
        assert "권한이 없습니다." in msg

    @pytest.mark.asyncio
    async def test_reason_excludes_account_no(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(
            status=401, body={"msg1": "토큰 만료"}))
        with pytest.raises(Exception) as ei:   # 401 ⇒ `BrokerAuthError`(갈래는 별 파일)
            await b.get_balance()
        assert "12345678" not in str(ei.value)


# ═══════════════════════════════════════════════════════════════
# 4. 실자금 주문 경로 0줄 — 거절 경로를 다시 센다
# ═══════════════════════════════════════════════════════════════

class TestDBOrderPathUntouched:
    @pytest.mark.asyncio
    async def test_buy_rejection_still_returns_result(self):
        """주문은 종전대로 ★예외가 아니라 success=False★ 다(이중주문 방지 규약)."""
        b = _broker()
        res = MagicMock()
        res.json.return_value = {"rt_cd": "1", "msg1": "주문가능금액 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=res)
        out = await b.buy("005930", 1, 70000)
        assert out.success is False
        assert out.message == "주문가능금액 부족"

    @pytest.mark.asyncio
    async def test_sell_rejection_still_returns_result(self):
        b = _broker()
        res = MagicMock()
        res.json.return_value = {"rt_cd": "1", "msg1": "보유수량 부족"}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=res)
        out = await b.sell("005930", 1, 70000)
        assert out.success is False
        assert out.message == "보유수량 부족"


# ═══════════════════════════════════════════════════════════════
# 5. 보유 목록은 종전 규약 그대로 (f8f282ed1) — 이 조각이 안 건드렸다
# ═══════════════════════════════════════════════════════════════

class TestDBHoldingsContractUntouched:
    @pytest.mark.asyncio
    async def test_holdings_failure_still_none(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(status=401, body={}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_holdings_empty_still_empty_list(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(return_value=_resp(
            body={"rt_cd": "0", "output1": []}))
        assert await b.get_holdings() == []
