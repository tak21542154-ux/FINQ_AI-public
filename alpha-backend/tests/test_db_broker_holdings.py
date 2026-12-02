"""DB금융투자 어댑터 ⟪보유 종목 조회⟫ — 실패를 「보유 0건」 으로 말하지 않는다(§178)

종전 `DBBroker.get_holdings` 는 `res.json()` 을 ★`status_code` 도 `rt_cd` 도 보지
않고★ 읽어 `data.get("output1", [])` 로 떨어뜨렸다. 이 어댑터는 KIS 규약
(`TTTC3320R`)이라 거절 본문에는 `output1` 이 아예 없다 — 그래서 401·500·권한 없음·
계좌번호 오류가 모두 ★미보유와 똑같은 `[]`★ 가 됐다.

받는 쪽(`/api/account/holdings`)은 실패를 `None`·예외로만 세어
`X-Holdings-Unreachable` 에 싣고 `[]` 는 그 수에 안 넣는다(`175aad370`) — 그래서 폰
계좌 탭은 남은 목록을 ★전부★ 로 읽고 「아직 체결된 종목이 없습니다」라고 단정했다.

여기서 못으로 박는 것 ::
  · 실패하는 길은 ★전부 `None`★ (네트워크·HTTP≠200·JSON 아님·dict 아님·`rt_cd != 0`)
  · `rt_cd == "0"` 인데 `output1` 이 없거나 비면 ★`[]`★ (「물어봤고 보유가 없다」)
  · 성공한 회의 값·보내는 요청은 ★한 자도 안 바뀐다★
"""
import httpx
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


def _resp(status: int = 200, payload=None, raises: bool = False) -> MagicMock:
    m = MagicMock()
    m.status_code = status
    if raises:
        m.json.side_effect = ValueError("본문이 JSON 이 아니다")
    else:
        m.json.return_value = payload
    return m


def _with(b: DBBroker, resp) -> DBBroker:
    b.client = AsyncMock()
    b.client.get = AsyncMock(return_value=resp)
    return b


OK_ROW = {
    "pdno": "005930", "prdt_name": "삼성전자", "hldg_qty": "10",
    "pchs_avg_pric": "70000", "prpr": "75000",
    "evlu_pfls_amt": "50000", "evlu_pfls_rt": "7.14",
}


# ═══════════════════════════════════════════════════════════════
# 1. 실패하는 길 — 전부 None
# ═══════════════════════════════════════════════════════════════

class TestDBHoldingsFailureIsNone:
    @pytest.mark.asyncio
    async def test_network_error_is_none(self):
        """네트워크·타임아웃 — 「못 물었다」다."""
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=httpx.ConnectError("연결 실패"))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_timeout_is_none(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=httpx.ReadTimeout("타임아웃"))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_http_401_is_none(self):
        """죽은 앱키 — 거절 본문에 `output1` 이 없다."""
        b = _with(_broker(), _resp(401, {"error_description": "인증 실패"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_http_500_is_none(self):
        b = _with(_broker(), _resp(500, {}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_body_not_json_is_none(self):
        """502 HTML 등 — 본문을 읽을 수 없다."""
        b = _with(_broker(), _resp(200, raises=True))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_body_not_dict_is_none(self):
        b = _with(_broker(), _resp(200, ["이것은 dict 가 아니다"]))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_rt_cd_1_is_none(self):
        """200 인데 `rt_cd=1` — 계좌번호 오류·권한 없음이 여기로 온다."""
        b = _with(_broker(), _resp(200, {
            "rt_cd": "1", "msg_cd": "40570000", "msg1": "계좌번호가 올바르지 않습니다.",
        }))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_rt_cd_missing_is_none(self):
        """`rt_cd` 가 아예 없는 답을 성공으로 읽지 않는다 — 이 파일의 주문 경로도
        `rt_cd == "0"` 만 성공으로 읽는다(`db_broker.py` buy/sell/정정/취소)."""
        b = _with(_broker(), _resp(200, {"output1": [OK_ROW]}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_rt_cd_1_with_output1_is_none(self):
        """거절인데 `output1` 이 들어 있어도 거절이다 — 수를 지어내지 않는다."""
        b = _with(_broker(), _resp(200, {"rt_cd": "1", "msg1": "거절", "output1": [OK_ROW]}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_output1_not_list_is_none(self):
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "output1": {"pdno": "005930"}}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_row_not_dict_is_none(self):
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "output1": [OK_ROW, "줄이 아니다"]}))
        assert await b.get_holdings() is None


# ═══════════════════════════════════════════════════════════════
# 2. `[]` 는 한 자도 안 바뀐다 — 「물어봤고 보유가 없다」
# ═══════════════════════════════════════════════════════════════

class TestDBHoldingsEmptyStillEmpty:
    @pytest.mark.asyncio
    async def test_rt_cd_0_empty_output1_is_empty_list(self):
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "output1": []}))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_rt_cd_0_no_output1_is_empty_list(self):
        """조회는 됐는데 칸이 없는 회 — 「보유 0건」 이 맞다."""
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "msg1": "정상처리 되었습니다."}))
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_rt_cd_0_output1_null_is_empty_list(self):
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "output1": None}))
        assert await b.get_holdings() == []


# ═══════════════════════════════════════════════════════════════
# 3. 성공한 회는 종전과 똑같다 (값·보내는 요청)
# ═══════════════════════════════════════════════════════════════

class TestDBHoldingsSuccessUnchanged:
    @pytest.mark.asyncio
    async def test_single_row_values_unchanged(self):
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "output1": [OK_ROW]}))
        rows = await b.get_holdings()
        assert rows == [{
            "code": "005930", "name": "삼성전자", "qty": 10,
            "avg_price": 70000.0, "cur_price": 75000.0,
            "pnl": 50000.0, "pnl_rate": 7.14,
        }]

    @pytest.mark.asyncio
    async def test_multiple_rows(self):
        b = _with(_broker(), _resp(200, {"rt_cd": "0", "output1": [
            OK_ROW,
            {"pdno": "000660", "prdt_name": "SK하이닉스", "hldg_qty": "5",
             "pchs_avg_pric": "160000", "prpr": "170000",
             "evlu_pfls_amt": "50000", "evlu_pfls_rt": "6.25"},
        ]}))
        rows = await b.get_holdings()
        assert [r["code"] for r in rows] == ["005930", "000660"]
        assert rows[1]["qty"] == 5

    @pytest.mark.asyncio
    async def test_request_is_byte_identical(self):
        """★보내는 요청은 0글자 바뀌지 않는다★ 주소·`tr_id`·파라미터 그대로 · 호출 1회."""
        b = _broker()
        captured = {}

        async def capture_get(url, **kwargs):
            captured["url"] = url
            captured["headers"] = kwargs.get("headers", {})
            captured["params"] = kwargs.get("params", {})
            return _resp(200, {"rt_cd": "0", "output1": []})

        b.client = AsyncMock()
        b.client.get = capture_get
        await b.get_holdings()
        assert captured["url"].endswith(
            "/uapi/domestic-stock/v1/trading/inquire-balance")
        assert captured["headers"]["tr_id"] == "VTTS3320R"  # 모의
        assert captured["params"] == {
            "CANO": "12345678", "ACNT_PRDT_CD": "01", "INQR_DVSN": "01",
        }

    @pytest.mark.asyncio
    async def test_real_mode_tr_id_unchanged(self):
        b = DBBroker(is_mock=False)
        b.token, b.app_key, b.app_secret = "tok", "ak", "as"
        b.account_no = "1234567801"
        captured = {}

        async def capture_get(url, **kwargs):
            captured["headers"] = kwargs.get("headers", {})
            return _resp(200, {"rt_cd": "0", "output1": []})

        b.client = AsyncMock()
        b.client.get = capture_get
        await b.get_holdings()
        assert captured["headers"]["tr_id"] == "TTTC3320R"

    @pytest.mark.asyncio
    async def test_calls_get_exactly_once(self):
        """재시도를 얹은 조각이 아니다 — 성공한 회도 실패한 회도 호출 1회다."""
        b = _with(_broker(), _resp(401, {}))
        assert await b.get_holdings() is None
        assert b.client.get.await_count == 1
