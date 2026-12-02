"""토스증권 어댑터 — 보유 종목 조회가 «못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178).

종전 `get_holdings` 는 `res.json()` 을 ★`status_code` 를 보지 않고★ 읽어
`data.get("data", [])` 로 떨어뜨렸다. 토스 거절 본문(401/403)에는 `data` 가 아예
없으니 ★미보유와 똑같은 `[]`★ 가 됐고, `account.py get_holdings` 는 `[]` 를
`X-Holdings-Unreachable` 에 세지 않아 폰 계좌 탭이 「아직 체결된 종목이 없습니다」
라고 ★단정★ 했다.

여기서 못 박는 것 ::
  · 실패하는 길은 ★전부 `None`★ (못 물었다)
  · 200 + `data` 가 ★있고 비었으면★ ★`[]`★ (물어봤고 보유가 없다) — 한 자도 안 바뀐다
  · 성공 회의 줄 모양·칸 이름·숫자는 ★종전과 0글자★
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.toss_broker import TossBroker


def _broker() -> TossBroker:
    b = TossBroker()
    b.token = "tok"
    b.app_key = "key"
    b.account_no = "12345678"
    return b


def _resp(status: int = 200, body=None, raise_json: bool = False):
    r = MagicMock()
    r.status_code = status
    if raise_json:
        r.json.side_effect = ValueError("not json")
    else:
        r.json.return_value = body
    return r


def _wire(b: TossBroker, resp) -> None:
    b.client = AsyncMock()
    b.client.get = AsyncMock(return_value=resp)


ROW = {
    "ticker": "005930", "name": "삼성전자", "quantity": 10,
    "avgPrice": 70000, "currentPrice": 75000, "pnl": 50000, "pnlRate": 7.14,
}


class TestTossHoldingsSuccess:
    """성공 회는 종전과 한 글자도 같다."""

    @pytest.mark.asyncio
    async def test_one_row_shape_unchanged(self):
        b = _broker()
        _wire(b, _resp(200, {"data": [ROW]}))
        rows = await b.get_holdings()
        assert rows == [{
            "code": "005930",
            "name": "삼성전자",
            "qty": 10,
            "avg_price": 70000.0,
            "current_price": 75000.0,
            "pnl": 50000.0,
            "pnl_rate": 7.14,
        }]

    @pytest.mark.asyncio
    async def test_two_rows_keep_order(self):
        b = _broker()
        second = dict(ROW, ticker="000660", name="SK하이닉스", quantity=3)
        _wire(b, _resp(200, {"data": [ROW, second]}))
        rows = await b.get_holdings()
        assert [r["code"] for r in rows] == ["005930", "000660"]
        assert rows[1]["qty"] == 3

    @pytest.mark.asyncio
    async def test_missing_fields_are_zero_not_none(self):
        """칸이 빠진 줄은 종전처럼 0 으로 채운다(규약 0글자 바뀜)."""
        b = _broker()
        _wire(b, _resp(200, {"data": [{"ticker": "035720"}]}))
        rows = await b.get_holdings()
        assert rows == [{
            "code": "035720", "name": "", "qty": 0, "avg_price": 0.0,
            "current_price": 0.0, "pnl": 0.0, "pnl_rate": 0.0,
        }]

    @pytest.mark.asyncio
    async def test_called_once_on_success(self):
        """재시도를 얹은 조각이 아니다 — 호출 1회."""
        b = _broker()
        _wire(b, _resp(200, {"data": [ROW]}))
        await b.get_holdings()
        assert b.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_unchanged(self):
        """보내는 요청은 0글자 바뀐다 — 주소·헤더 그대로."""
        b = _broker()
        _wire(b, _resp(200, {"data": []}))
        await b.get_holdings()
        args, kwargs = b.client.get.await_args
        assert args[0] == (
            "https://openapi.tossinvest.com/sandbox"
            "/api/v1/accounts/12345678/holdings"
        )
        assert kwargs["headers"]["Authorization"] == "Bearer tok"
        assert kwargs["headers"]["appKey"] == "key"


class TestTossHoldingsEmptyIsStillEmpty:
    """★`[]` 는 한 자도 안 바뀐다★ 물어봤고 보유가 없는 회."""

    @pytest.mark.asyncio
    async def test_empty_list_is_empty_list(self):
        b = _broker()
        _wire(b, _resp(200, {"data": []}))
        rows = await b.get_holdings()
        assert rows == []
        assert rows is not None

    @pytest.mark.asyncio
    async def test_empty_with_other_envelope_keys(self):
        b = _broker()
        _wire(b, _resp(200, {"code": "0", "message": "OK", "data": []}))
        assert await b.get_holdings() == []


class TestTossHoldingsUnreachable:
    """실패하는 길은 전부 `None` — 「보유 0건」 이 아니다(§178)."""

    @pytest.mark.asyncio
    async def test_http_401_is_none(self):
        """실전 경로는 `Authorization` 없이 401 이다(registry 실측)."""
        b = _broker()
        _wire(b, _resp(401, {"message": "Unauthorized"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_http_403_sandbox_is_none(self):
        """`/sandbox` 경로는 403 「요청한 API 경로를 지원하지 않습니다」다."""
        b = _broker()
        _wire(b, _resp(403, {"message": "요청한 API 경로를 지원하지 않습니다"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_http_500_is_none(self):
        b = _broker()
        _wire(b, _resp(500, {"message": "server error"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_body_not_json_is_none(self):
        """502 HTML 등 — 본문이 JSON 이 아닌 회."""
        b = _broker()
        _wire(b, _resp(200, None, raise_json=True))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_body_not_dict_is_none(self):
        b = _broker()
        _wire(b, _resp(200, [ROW]))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_no_data_key_is_none(self):
        """★이 줄이 종전의 거짓말이다★ 거절 본문에는 `data` 가 없다."""
        b = _broker()
        _wire(b, _resp(200, {"code": "E001", "message": "계좌번호 오류"}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_data_null_is_none(self):
        b = _broker()
        _wire(b, _resp(200, {"data": None}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_data_dict_is_none(self):
        """`data` 가 list 가 아닌 회 — 꼴을 모르니 0건으로 단정하지 않는다."""
        b = _broker()
        _wire(b, _resp(200, {"data": {"holdings": [ROW]}}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_row_not_dict_is_none(self):
        b = _broker()
        _wire(b, _resp(200, {"data": ["005930"]}))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_network_exception_is_none(self):
        b = _broker()
        b.client = AsyncMock()
        b.client.get = AsyncMock(side_effect=TimeoutError("timeout"))
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_no_status_code_attr_is_none(self):
        """`status_code` 를 안 들고 오는 응답 객체도 「못 물었다」다."""
        b = _broker()
        r = MagicMock(spec=["json"])
        r.json.return_value = {"data": [ROW]}
        _wire(b, r)
        assert await b.get_holdings() is None


class TestTossHoldingsUntouched:
    """이 조각이 건드리지 않은 것."""

    @pytest.mark.asyncio
    async def test_balance_success_unchanged(self):
        """잔고 ★성공 회★ 의 숫자는 이 조각에 0줄이다 — 종전 그대로 읽는다.

        ★`status_code` 를 세운다 — 왜 바꿨는지 숨기지 않는다(§178)★ 종전 이 시험은
        그것을 안 세워 「잔고 조회는 HTTP 상태를 보지 않는다」 를 못 박고 있었다.
        그 자리는 별건으로 적어 두었던 ⟪거절 본문을 「0원」 으로 말한다⟫ 이고,
        그 별건을 닫으면서(아래 `test_toss_broker_balance.py`) 이 시험의 ★뜻★
        (「보유 목록을 고친 것이 잔고 숫자를 바꾸지 않았다」)은 그대로 두고
        세우지 않았던 한 줄만 세웠다.
        """
        b = _broker()
        r = MagicMock()
        r.status_code = 200
        r.json.return_value = {"data": {"totalAsset": 10000000, "availableCash": 5000000,
                                        "stockValue": 5000000, "totalPnl": 200000,
                                        "pnlRate": 4.0}}
        _wire(b, r)
        bal = await b.get_balance()
        assert bal.total_asset == 10000000
        assert bal.pnl_rate == 4.0

    @pytest.mark.asyncio
    async def test_real_mode_url(self):
        b = TossBroker(is_mock=False)
        b.token = "tok"
        b.account_no = "87654321"
        _wire(b, _resp(200, {"data": []}))
        await b.get_holdings()
        assert b.client.get.await_args[0][0] == (
            "https://openapi.tossinvest.com/api/v1/accounts/87654321/holdings"
        )
