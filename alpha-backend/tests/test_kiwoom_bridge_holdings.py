"""키움 OCX 브리지 어댑터 ⟪보유 종목 조회⟫ — 「브리지 미가동」 을 「보유 0건」 으로
말하지 않는다(§178)

종전 `KiwoomBridgeBroker.get_holdings` 는 `except Exception: return []` ★한 줄★ 이
전부였다. `_get` 이 올리는 `ConnectionError`(「Bridge 가 가동되지 않았습니다 —
`실행_키움.bat` …」)·`raise_for_status()` 의 HTTP 오류·본문이 JSON 이 아닌 회가
★모두★ 「보유 없음」 이 됐고, 브리지가 `{"ok": False, "error": "not connected"}` 로
답한 회는 ★아예 보지도 않았다★.

이 어댑터가 두드리는 것은 ★고객 PC 의 localhost:5000 브리지★ 다 — 영웅문을 닫거나
PC 가 절전에 들거나 `실행_키움.bat` 을 안 켜면 꺼진다.

받는 쪽(`/api/account/holdings`)은 실패를 `None`·예외로만 세어
`X-Holdings-Unreachable` 에 싣고 `[]` 는 그 수에 안 넣는다 — 그래서 폰 계좌 탭은
남은 목록을 ★전부★ 로 읽고 「아직 체결된 종목이 없습니다」라고 단정했다.
브리지만 꺼져 있었는데 말이다.

여기서 못으로 박는 것 ::
  · 실패하는 길은 ★전부 `None`★ (브리지 미가동·타임아웃·HTTP 오류·JSON 아님·
    dict 아님·`ok` 거짓/없음·`positions`/`holdings` 칸이 아예 없음·줄이 dict 아님)
  · `ok` 가 참이고 칸이 ★있고 비었으면★ `[]` — 그 0 은 참이다
    (브리지는 opw00018 이 돌아오면 보유가 없어도 칸을 항상 싣는다)
  · 성공한 회의 값·칸 이름·보내는 요청은 ★한 자도 안 바뀐다★
  · ★모의 경로는 0줄 바뀐다★
"""
import httpx
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker


def _broker() -> KiwoomBridgeBroker:
    b = KiwoomBridgeBroker(is_mock=False, bridge_url="http://localhost:5000")
    b.connected = True
    b._account_no = "8012345611"
    return b


def _resp(payload=None, status: int = 200, raises: bool = False) -> MagicMock:
    """httpx.Response 흉내 — `raise_for_status`·`json` 만 쓴다."""
    m = MagicMock()
    m.status_code = status
    if status >= 400:
        m.raise_for_status.side_effect = httpx.HTTPStatusError(
            f"HTTP {status}", request=MagicMock(), response=MagicMock())
    else:
        m.raise_for_status.return_value = None
    if raises:
        m.json.side_effect = ValueError("본문이 JSON 이 아니다")
    else:
        m.json.return_value = payload
    return m


def _with(b: KiwoomBridgeBroker, resp=None, exc=None) -> KiwoomBridgeBroker:
    client = AsyncMock()
    if exc is not None:
        client.get = AsyncMock(side_effect=exc)
    else:
        client.get = AsyncMock(return_value=resp)
    b._client = client
    b._ensure_client = lambda: None  # type: ignore[method-assign]
    return b


_ROW = {
    "shcode": "005930", "hname": "삼성전자",
    "qty": 10, "avg_price": 70000, "cur_price": 72000,
}


# ── 실패하는 길은 전부 None ────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_bridge_down_is_none():
    """★이 조각의 본체★ 브리지가 안 떠 있으면 `_get` 이 ConnectionError 를 올린다."""
    b = _with(_broker(), exc=httpx.ConnectError("conn refused"))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_timeout_is_none():
    b = _with(_broker(), exc=httpx.ReadTimeout("timeout"))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_http_500_is_none():
    b = _with(_broker(), _resp(status=500))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_body_not_json_is_none():
    b = _with(_broker(), _resp(raises=True))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_body_not_dict_is_none():
    b = _with(_broker(), _resp(payload=["보유", "목록"]))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_not_connected_is_none():
    """브리지가 제 입으로 「안 됐다」고 말한 회 — `bridge_server.py:1075` 의 꼴."""
    b = _with(_broker(), _resp(payload={"ok": False, "error": "not connected"}))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_ok_missing_is_none():
    """`ok` 칸이 아예 없는 응답 — `get_balance` 와 같은 판정이다."""
    b = _with(_broker(), _resp(payload={"holdings": [_ROW]}))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_ok_true_but_no_holdings_key_is_none():
    """★브리지 캐시가 한 번도 안 채워진 회★ `bridge_server.py:1080` 은 빈 캐시에도
    `ok=True` 를 붙여 보낸다(장 마감 단락·TR 실패·접속 직후). 보유가 참으로 0줄인
    회는 칸이 ★있다★(`bridge_server.py:469`) — 없으면 「못 물었다」다."""
    b = _with(_broker(), _resp(payload={"ok": True, "account_no": "8012345611"}))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_holdings_not_a_list_is_none():
    b = _with(_broker(), _resp(payload={"ok": True, "holdings": {"shcode": "005930"}}))
    assert await b.get_holdings() is None


@pytest.mark.asyncio
async def test_row_not_a_dict_is_none():
    """줄이 dict 가 아니면 라우트의 `row.get(...)` 이 터져 계좌 화면이 500 이었다."""
    b = _with(_broker(), _resp(payload={"ok": True, "holdings": ["005930"]}))
    assert await b.get_holdings() is None


# ── [] 는 「물어봤고 보유가 없다」 인 회만 ─────────────────────────────────

@pytest.mark.asyncio
async def test_empty_holdings_list_is_empty_not_none():
    """★`[]` 는 한 자도 안 바뀐다★ 칸이 있고 비었으면 그 0 은 참이다."""
    b = _with(_broker(), _resp(payload={"ok": True, "holdings": []}))
    assert await b.get_holdings() == []


@pytest.mark.asyncio
async def test_empty_positions_list_is_empty_not_none():
    b = _with(_broker(), _resp(payload={"ok": True, "positions": []}))
    assert await b.get_holdings() == []


# ── 성공한 회는 종전과 0글자 다르지 않다 ──────────────────────────────────

@pytest.mark.asyncio
async def test_holdings_passthrough_unchanged():
    """칸 이름을 손대지 않고 그대로 넘긴다 — 라우트가 `shcode`·`hname` 을 읽는다."""
    b = _with(_broker(), _resp(payload={"ok": True, "holdings": [_ROW]}))
    rows = await b.get_holdings()
    assert rows == [_ROW]
    assert rows[0]["shcode"] == "005930" and rows[0]["hname"] == "삼성전자"


@pytest.mark.asyncio
async def test_positions_wins_over_holdings():
    """종전 `or` 사슬과 ★같은 순서★ — positions 가 먼저다."""
    other = {"shcode": "000660", "hname": "SK하이닉스", "qty": 1}
    b = _with(_broker(), _resp(payload={
        "ok": True, "positions": [_ROW], "holdings": [other]}))
    assert await b.get_holdings() == [_ROW]


@pytest.mark.asyncio
async def test_empty_positions_falls_through_to_holdings():
    """종전 `or` 사슬과 같다 — positions 가 비면 holdings 를 본다."""
    b = _with(_broker(), _resp(payload={
        "ok": True, "positions": [], "holdings": [_ROW]}))
    assert await b.get_holdings() == [_ROW]


@pytest.mark.asyncio
async def test_sends_exactly_one_get_to_balance():
    """★보내는 요청 0글자 바뀜★ 성공한 회는 `GET {bridge}/balance` 호출 1회."""
    b = _with(_broker(), _resp(payload={"ok": True, "holdings": [_ROW]}))
    await b.get_holdings()
    assert b._client.get.await_count == 1
    assert b._client.get.await_args.args[0] == "http://localhost:5000/balance"


# ── 모의 경로는 0줄 바뀐다 ────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_mock_path_untouched_and_hits_no_http():
    """모의는 브리지를 두드리지 않고 MockBroker 에 위임한다 — 종전 그대로."""
    b = KiwoomBridgeBroker(is_mock=True)
    b._client = AsyncMock()
    b._client.get = AsyncMock(side_effect=AssertionError("모의가 HTTP 를 쳤다"))
    b._mock.get_holdings = AsyncMock(return_value=[_ROW])  # type: ignore[union-attr]
    assert await b.get_holdings() == [_ROW]
    assert b._client.get.await_count == 0
