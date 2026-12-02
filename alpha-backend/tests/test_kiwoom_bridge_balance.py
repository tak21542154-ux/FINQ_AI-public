"""키움 OCX 브리지 어댑터 ⟪잔고 조회⟫ — 「브리지 미가동」 을 「0원」 으로 말하지
않는다(§178)

종전 `KiwoomBridgeBroker.get_balance` 는 실패하는 길이 ★전부★
`AccountBalance()`(총자산·예수금·주식평가·평가손익이 모두 0원)였다 ::
`except Exception: return AccountBalance()` 가 `_get` 이 올리는
`ConnectionError`(「Bridge 가 가동되지 않았습니다 — `실행_키움.bat` …」)·
`raise_for_status()` 의 HTTP 오류·본문이 JSON 이 아닌 회를 삼켰고,
브리지가 `{"ok": False, "error": "not connected"}` 로 답한 회(영웅문 미로그인 ·
`bridge_server.py:1075`)도 같은 0원으로 흘렀다.

★고객은 그 0원을 「살 돈이 없다」로 읽는다★ 그리고 받는 쪽은 진작부터 예외만을
「못 물었다」로 세고 있었다 — `GET /api/instances/{id}/stock-balance`
(`instances.py:1977`)는 `except Exception` 에서 칸을 비우고
`open_orders_error_reason(e)` 로 사유를 적는다. 0원을 주면 그 사유 자리가 영영
비고 「0원」 이 ★사실처럼★ 적힌다.

★같은 거짓말의 일곱째 어댑터다★ 한투 2026-08-24 · 키움 `1600374f5` ·
LS `189173d69` · Alpaca `d7d3a387e` · DB `ce4a5a165` · 토스 `744e6317e` 로
「0원 계열은 전부 닫혔다」 고 적었는데 ★이 어댑터가 그 셈에 없었다★.
같은 파일의 `get_holdings`(`24972279b`)가 ★같은 사유★ 로 「보유 0건」 거짓말을
닫은 자리이고, 이 시험은 그 시험(`test_kiwoom_bridge_holdings.py`)의 꼴을 그대로
쓴다(새 하네스 0개).

여기서 못으로 박는 것 ::
  · 실패하는 길은 ★전부 예외★ (브리지 미가동·타임아웃·HTTP 오류·JSON 아님·
    dict 아님·`ok` 거짓/없음·금액 칸이 아예 0개)
  · 브리지가 말한 사유(`error`)가 ★그 예외 문장에 실린다★
  · `ok` 가 참이고 금액 칸이 ★하나라도★ 왔으면 성공이다 — 그 회의 값·`or 0`
    폴백·이름표(`cash_field`)는 ★한 글자도 안 바뀐다★
  · ★모의 경로는 0줄 바뀐다★ (브리지에 닿지 않고 `_mock` 이 답한다)
  · ★보내는 요청은 0글자 안 바뀐다★ `GET {bridge}/balance` · 호출 1회
"""
import httpx
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.broker_base import AccountBalance
from app.adapters.kiwoom_bridge_broker import (
    _BALANCE_AMOUNT_KEYS,
    KiwoomBridgeBroker,
)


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


#: 브리지가 실제로 싣는 꼴 — `merge_balance_snapshot`(`bridge_server.py:459`) +
#: `get_deposit` 이 채운 캐시에 핸들러가 `ok`·`account_no` 를 얹는다.
_OK = {
    "ok": True,
    "account_no": "8012345611",
    "total_asset": 12_345_678,
    "deposit": 2_000_000,
    "deposit_field": "주문가능금액",
    "holdings": [],
    "market_closed": False,
    "market_session": "regular",
}


# ─────────────────────────────────────────────────────────────────────────
# ① 실패하는 길은 전부 예외다 — 0원이 아니다
# ─────────────────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_bridge_down_raises_instead_of_zero_won():
    """★영웅문·브리지가 꺼진 회★ — 종전에는 「총자산 0원」 이었다."""
    b = _with(_broker(), exc=httpx.ConnectError("connection refused"))
    with pytest.raises(ConnectionError) as ei:
        await b.get_balance()
    # 고객이 읽어야 하는 안내가 그대로 실려 올라간다.
    assert "실행_키움.bat" in str(ei.value)


@pytest.mark.asyncio
async def test_timeout_raises():
    b = _with(_broker(), exc=httpx.ReadTimeout("too slow"))
    with pytest.raises(httpx.ReadTimeout):
        await b.get_balance()


@pytest.mark.asyncio
async def test_http_error_raises():
    b = _with(_broker(), resp=_resp(status=500))
    with pytest.raises(httpx.HTTPStatusError):
        await b.get_balance()


@pytest.mark.asyncio
async def test_body_is_not_json_raises():
    b = _with(_broker(), resp=_resp(raises=True))
    with pytest.raises(ValueError):
        await b.get_balance()


@pytest.mark.asyncio
async def test_body_is_not_a_dict_raises():
    """모양을 모르는 답을 0원으로 지어내지 않는다(§178)."""
    b = _with(_broker(), resp=_resp(payload=["보유", "목록"]))
    with pytest.raises(RuntimeError) as ei:
        await b.get_balance()
    assert "알아볼 수 없" in str(ei.value)


@pytest.mark.asyncio
async def test_bridge_said_not_connected_raises_with_its_reason():
    """★브리지가 「안 됐다」고 말한 회★ — 영웅문 미로그인(`bridge_server.py:1075`)."""
    b = _with(_broker(), resp=_resp({"ok": False, "error": "not connected"}))
    with pytest.raises(RuntimeError) as ei:
        await b.get_balance()
    assert "not connected" in str(ei.value)


@pytest.mark.asyncio
async def test_ok_missing_is_a_failure_too():
    """`ok` 칸이 아예 없는 답 — 「성공」 으로 읽지 않는다."""
    b = _with(_broker(), resp=_resp({"error": "뭔가 틀렸다"}))
    with pytest.raises(RuntimeError):
        await b.get_balance()


@pytest.mark.asyncio
async def test_ok_true_but_no_amount_field_is_unreachable():
    """★빈 캐시에도 `ok=True` 가 붙는다(`bridge_server.py:1080`)★ 영웅문 접속
    직후·장 마감 단락·TR 실패 — 「0원」 이 아니라 「못 물었다」다."""
    b = _with(_broker(), resp=_resp({
        "ok": True, "account_no": "8012345611",
        "market_closed": True, "market_session": "closed",
    }))
    with pytest.raises(RuntimeError) as ei:
        await b.get_balance()
    assert "아직 한 번도" in str(ei.value)


# ─────────────────────────────────────────────────────────────────────────
# ② 성공한 회는 한 글자도 안 바뀐다
# ─────────────────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_success_is_unchanged():
    b = _with(_broker(), resp=_resp(dict(_OK)))
    bal = await b.get_balance()
    assert bal.total_asset == 12_345_678
    assert bal.available_cash == 2_000_000
    assert bal.cash_field == "주문가능금액"
    assert bal.cash_field_expected is True
    # 보내는 요청이 0글자 바뀌었는지 — 주소·호출 횟수.
    b._client.get.assert_awaited_once()
    assert b._client.get.await_args.args[0] == "http://localhost:5000/balance"


@pytest.mark.asyncio
async def test_old_bridge_without_label_keeps_the_number():
    """이름표를 안 싣는 옛 브리지 — 숫자를 지우지 않는다(`test_kiwoom_bridge_cash_field`)."""
    b = _with(_broker(), resp=_resp({"ok": True, "deposit": 10_000_000}))
    bal = await b.get_balance()
    assert bal.available_cash == 10_000_000
    assert bal.cash_field is None
    assert bal.cash_field_expected is True


@pytest.mark.asyncio
@pytest.mark.parametrize("key", _BALANCE_AMOUNT_KEYS)
async def test_any_single_amount_field_counts_as_answered(key):
    """★금액 칸이 하나라도 왔으면 조회는 성공이다★ 나머지 칸의 0 은 종전 그대로."""
    b = _with(_broker(), resp=_resp({"ok": True, key: 1}))
    bal = await b.get_balance()
    assert isinstance(bal, AccountBalance)


@pytest.mark.asyncio
async def test_zero_that_really_came_stays_zero():
    """★0 이 맞는 답인 회는 0 그대로다★ 칸이 왔고 값이 0 이면 그 0 은 참이다."""
    b = _with(_broker(), resp=_resp({"ok": True, "total_asset": 0, "deposit": 0}))
    bal = await b.get_balance()
    assert bal.total_asset == 0
    assert bal.available_cash == 0


# ─────────────────────────────────────────────────────────────────────────
# ③ 모의 경로는 0줄 바뀐다
# ─────────────────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_mock_path_never_touches_the_bridge():
    b = KiwoomBridgeBroker(is_mock=True)
    b._client = AsyncMock()
    bal = await b.get_balance()
    assert isinstance(bal, AccountBalance)
    b._client.get.assert_not_awaited()


def test_amount_keys_are_the_ones_the_method_reads():
    """★표가 헛돌지 않게 센다★ `get_balance` 가 `data.get(...)` 으로 읽는 금액 칸
    이름이 늘거나 줄면 이 시험이 먼저 깨진다 — 표만 남고 판정이 비는 것을 막는다."""
    import inspect
    src = inspect.getsource(KiwoomBridgeBroker.get_balance)
    body = src.split('return AccountBalance(', 1)[1]
    for key in _BALANCE_AMOUNT_KEYS:
        assert f'"{key}"' in body, f"{key} 를 읽는 자리가 없다"


# ─────────────────────────────────────────────────────────────────────────
# ④ 브리지가 **제 이름으로** 싣는 칸 — 주식평가·평가손익·수익률 (2026-10-04)
#
# ★종전에는 이 셋이 언제나 0 이었다★ 어댑터가 찾던 이름
# (`stock_value`·`total_pnl`·`pnl_rate`)과 브리지가 싣는 이름
# (`total_eval`·`total_profit`·`total_profit_rate` ·
#  `bridge_server.py:459` `merge_balance_snapshot`)이 ★한 번도 겹치지 않아★
# `or 0` 이 늘 0 을 집었다 — 보유 종목이 있어도 고객 잔고 화면의
# 「주식평가금액」(`instances.py:2005` → `stock_value`)이 0원이고, 자산 스냅샷의
# 평가손익(`instance_sync_engine:490` → `total_pnl`)도 0원이었다.
# ─────────────────────────────────────────────────────────────────────────
#: 브리지가 opw00018 을 읽은 회에 `/balance` 가 실제로 내려보내는 꼴.
#: (`merge_balance_snapshot` 의 payload + `get_deposit` 이 채운 `deposit`)
_BRIDGE_REAL = {
    "ok": True,
    "account_no": "8012345611",
    "total_buy": 9_000_000,
    "total_eval": 9_500_000,
    "total_profit": 500_000,
    "total_profit_rate": 5.56,
    "estimated_assets": 11_500_000,
    "total_asset": 11_500_000,
    "deposit": 2_000_000,
    "deposit_field": "주문가능금액",
    "holdings": [{"shcode": "005930", "hname": "삼성전자", "qty": 100}],
}


@pytest.mark.asyncio
async def test_bridge_own_names_are_read_not_zero():
    """★브리지가 싣는 이름을 읽는다★ 종전에는 세 칸이 전부 0 이었다."""
    b = _with(_broker(), resp=_resp(dict(_BRIDGE_REAL)))
    bal = await b.get_balance()
    assert bal.stock_value == 9_500_000, "주식평가금액이 `total_eval` 에서 와야 한다"
    assert bal.total_pnl == 500_000, "평가손익이 `total_profit` 에서 와야 한다"
    assert bal.pnl_rate == 5.56, "수익률이 `total_profit_rate` 에서 와야 한다"
    # 종전부터 맞던 칸은 한 글자도 안 바뀐다.
    assert bal.total_asset == 11_500_000
    assert bal.available_cash == 2_000_000
    assert bal.cash_field == "주문가능금액"
    # 보내는 요청은 0글자 안 바뀐다 — 주소·호출 횟수.
    b._client.get.assert_awaited_once()
    assert b._client.get.await_args.args[0] == "http://localhost:5000/balance"


@pytest.mark.asyncio
async def test_loss_account_keeps_its_sign():
    """★손실 계좌의 마이너스를 0 으로 뭉개지 않는다★"""
    b = _with(_broker(), resp=_resp({
        **_BRIDGE_REAL, "total_profit": -1_200_000, "total_profit_rate": -11.4,
    }))
    bal = await b.get_balance()
    assert bal.total_pnl == -1_200_000
    assert bal.pnl_rate == -11.4


@pytest.mark.asyncio
async def test_legacy_names_still_win():
    """★종전 이름이 먼저다★ 그 이름으로 오는 회는 값이 안 바뀐다."""
    b = _with(_broker(), resp=_resp({
        **_BRIDGE_REAL,
        "stock_value": 1, "total_pnl": 2, "pnl_rate": 3,
    }))
    bal = await b.get_balance()
    assert (bal.stock_value, bal.total_pnl, bal.pnl_rate) == (1, 2, 3)


@pytest.mark.asyncio
@pytest.mark.parametrize("key,attr", [
    ("total_eval", "stock_value"),
    ("total_profit", "total_pnl"),
    ("total_profit_rate", "pnl_rate"),
])
async def test_bridge_own_name_alone_counts_as_answered(key, attr):
    """★이 이름만 온 회도 「못 물었다」가 아니다★ 금액 칸 표에 함께 들어간다."""
    b = _with(_broker(), resp=_resp({"ok": True, key: 7}))
    bal = await b.get_balance()
    assert getattr(bal, attr) == 7


@pytest.mark.asyncio
async def test_holdings_but_zero_eval_is_still_zero():
    """★0 이 맞는 답인 회는 0 그대로다★ 브리지가 0 을 실어 보냈으면 그 0 은 참이다."""
    b = _with(_broker(), resp=_resp({
        **_BRIDGE_REAL, "total_eval": 0, "total_profit": 0, "total_profit_rate": 0,
    }))
    bal = await b.get_balance()
    assert (bal.stock_value, bal.total_pnl, bal.pnl_rate) == (0, 0, 0)


def test_the_names_match_what_the_bridge_actually_loads():
    """★시험이 브리지 소스를 되묻는다★ 브리지가 싣는 이름이 바뀌면 여기서 깨진다 —
    표만 남고 실제 응답과 어긋나는 것을 막는다(이 조각이 고친 그 병이다)."""
    from pathlib import Path
    src = Path(__file__).resolve().parents[2] / "broker_bridge" / "bridge_server.py"
    body = src.read_text(encoding="utf-8")
    for key in ("total_eval", "total_profit", "total_profit_rate"):
        assert f'"{key}":' in body, f"브리지가 {key} 를 싣지 않는다"
        assert key in _BALANCE_AMOUNT_KEYS, f"{key} 가 금액 칸 표에 없다"
