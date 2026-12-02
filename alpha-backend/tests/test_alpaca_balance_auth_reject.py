# -*- coding: utf-8 -*-
"""Alpaca(미국주식) 잔고 조회 — ⟪증권사가 자격증명을 거절한 회⟫ 만 `auth` 로 올린다.

조각 `ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊂⁴`(2026-10-14) — 한투 `c2edfb7c6` · 키움 `ab3251a59` ·
DB금융투자 `64281d681` · LS증권 `419284d76` 이 닫은 자리의 ★Alpaca 몫★ 이다.

세는 것 ::
  ⑴ 401·403 ⇒ `BrokerAuthError` 이고 `upstream_error_kind` 가 `auth` 라 한다
      (그 한 줄이 계좌 목록의 ⚠ 를 세우는 잣대다 — `_sync_one`).
  ⑵ 그 밖의 실패(400·429·500·502·503·상태 없음) ⇒ 종전대로 `RuntimeError` 이고
      `auth` 가 ★아니다★ — 멀쩡한 계좌에 없는 병을 적지 않는다(§178).
  ⑶ 본문 `code` 로 새 갈래를 ★0개★ 만들었다 — 이 저장소에 적힌 Alpaca 오류코드
      증거는 `40110000` 하나이고 그것은 401·403 과 ★함께★ 왔다(HTTP 갈래가 이미
      그 회를 가른다) · 200 으로 받은 본문은 한 바이트도 안 바뀐다.
  ⑷ 고객이 읽는 문구는 갈래와 무관하게 종전 그대로다.
  ⑸ 성공한 회·모의 경로는 이 판정을 한 줄도 지나지 않는다.
  ⑹ 보유 목록(`get_holdings`)은 0줄 바뀌지 않았다 — 거절은 여전히 `None` 이다.
  ⑺ 어댑터가 ★한 벌을 그대로 쓰는가★ 를 소스로 센다(사본을 만들면 빨강).
"""
import inspect

import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters import alpaca_broker as alpaca_mod
from app.adapters.alpaca_broker import AlpacaBroker
from app.brokers.base import BrokerAuthError
from app.services.upstream_error_text import upstream_error_kind


OK_BODY = {
    "portfolio_value": "12345.67",
    "cash": "1000.5",
    "long_market_value": "11345.17",
    "equity": "12345.67",
    "last_equity": "12000.00",
}


def _res(status, body, *, json_raises: bool = False):
    res = MagicMock()
    res.status_code = status
    if json_raises:
        res.json.side_effect = ValueError("not json")
    else:
        res.json.return_value = body
    return res


def _broker(status, body, **kw) -> AlpacaBroker:
    """실키가 박힌 어댑터 — HTTP 는 전부 가짜다(증권사 호출 0회)."""
    b = AlpacaBroker(is_mock=False)
    b._api_key = "ak"
    b._api_secret = "as"
    b._account_no = "9999999901"
    b._client = MagicMock()
    b._client.get = AsyncMock(return_value=_res(status, body, **kw))
    return b


class TestAlpacaBalanceAuthReject:
    # ── ⑴ 자격증명 거절 둘 ──────────────────────────────────────────
    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_raises_broker_auth_error(self, status):
        b = _broker(status, {"code": 40110000, "message": "access key verification failed"})
        with pytest.raises(BrokerAuthError):
            await b.get_balance()

    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_is_kind_auth(self, status):
        """★이 조각이 세우는 화면 한 줄의 잣대★ `_sync_one` 이 보는 그 값이다."""
        b = _broker(status, {"message": "forbidden"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert upstream_error_kind(ei.value) == "auth"

    # ── ⑵ 그 밖의 실패는 종전대로다 ────────────────────────────────
    @pytest.mark.parametrize("status", [400, 429, 500, 502, 503])
    @pytest.mark.asyncio
    async def test_other_status_stays_runtime_error(self, status):
        b = _broker(status, {"message": "upstream busy"})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert upstream_error_kind(ei.value) != "auth"

    @pytest.mark.asyncio
    async def test_status_missing_is_not_auth(self):
        """상태를 못 읽은 회는 ⟪모른다⟫ 다 — 「키를 확인하세요」 로 말하지 않는다."""
        res = MagicMock()
        del res.status_code          # getattr(res, "status_code", None) → None
        res.json.return_value = {"message": "???"}
        b = AlpacaBroker(is_mock=False)
        b._api_key, b._api_secret = "ak", "as"
        b._client = MagicMock()
        b._client.get = AsyncMock(return_value=res)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert "응답에 없음" in str(ei.value)

    @pytest.mark.asyncio
    async def test_body_not_json_keeps_status_branch(self):
        """502 HTML 등 — 본문을 못 읽어도 상태로 가른다(여전히 auth 아님)."""
        b = _broker(502, None, json_raises=True)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)

    @pytest.mark.asyncio
    async def test_body_not_json_with_401_is_auth(self):
        """401 + 읽을 수 없는 본문도 ⟪증권사가 거절했다⟫ 다 — 상태가 말했다."""
        b = _broker(401, None, json_raises=True)
        with pytest.raises(BrokerAuthError):
            await b.get_balance()

    @pytest.mark.asyncio
    async def test_network_error_is_not_auth(self):
        """연결 자체가 안 된 회를 「키가 틀렸다」 로 말하지 않는다."""
        b = AlpacaBroker(is_mock=False)
        b._api_key, b._api_secret = "ak", "as"
        b._client = MagicMock()
        b._client.get = AsyncMock(side_effect=OSError("connection reset"))
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)

    # ── ⑶ 본문 `code` 로 새 갈래를 0개 만들었다 ──────────────────────
    @pytest.mark.asyncio
    async def test_200_with_error_code_body_is_untouched(self):
        """200 으로 온 본문은 ★한 바이트도★ 안 바뀐다 — `code` 를 읽지 않는다.

        Alpaca 의 어느 `code` 가 자격증명 거절인지 ⟪실측⟫ 한 것이 이 저장소에
        0건이다 ⇒ 코드 족보를 지어내면 멀쩡한 계좌에 없는 병을 적는다(§178).
        ★종전 거동을 그대로 센다★ 금액 칸이 없는 200 은 `float(... or 0)` 을 타
        `AccountBalance` 0 이 된다 — 이 조각은 그 자리를 ★0줄★ 바꿨다(그것을
        고치려면 ⟪Alpaca 가 200 으로 거절한다⟫ 는 실측이 먼저다).
        """
        b = _broker(200, {"code": 40110000, "message": "access key verification failed"})
        bal = await b.get_balance()                     # 터지지 않는다(종전 그대로)
        assert bal.total_asset == 0.0

    @pytest.mark.asyncio
    async def test_200_unparsable_amount_is_still_not_auth(self):
        """200 인데 금액 칸이 숫자가 아닌 회 — 종전 그대로이고 `auth` 가 아니다."""
        b = _broker(200, {"portfolio_value": "N/A", "cash": "0",
                          "long_market_value": "0", "equity": "0", "last_equity": "0"})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert "숫자" in str(ei.value)

    @pytest.mark.asyncio
    async def test_auth_branch_does_not_need_the_body_code(self):
        """`code` 가 아예 없는 401 도 `auth` 다 — 가르는 것은 HTTP 다."""
        b = _broker(401, {"message": "access key verification failed"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert upstream_error_kind(ei.value) == "auth"

    # ── ⑷ 문구는 갈래와 무관하게 종전 그대로다 ──────────────────────
    @pytest.mark.parametrize("status", [401, 403, 500])
    @pytest.mark.asyncio
    async def test_message_is_the_same_one_line_for_both_branches(self, status):
        b = _broker(status, {"message": "access key verification failed"})
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        assert str(ei.value) == (
            f"Alpaca 잔고 조회 실패 — access key verification failed (HTTP {status})")

    @pytest.mark.asyncio
    async def test_reason_carries_no_account_amounts(self):
        b = _broker(401, {"message": "forbidden", "cash": "46455000.0",
                          "portfolio_value": "46455000.0"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "46455000" not in str(ei.value)

    # ── ⑸ 통한 회·모의는 이 판정을 지나지 않는다 ──────────────────
    @pytest.mark.asyncio
    async def test_200_success_is_unchanged(self):
        b = _broker(200, OK_BODY)
        bal = await b.get_balance()
        assert bal.total_asset == pytest.approx(12345.67)
        assert bal.available_cash == pytest.approx(1000.5)

    @pytest.mark.asyncio
    async def test_mock_path_is_unchanged(self):
        b = AlpacaBroker(is_mock=True)
        bal = await b.get_balance()
        assert bal.total_asset == 100_000.0

    # ── ⑹ 보유 목록은 0줄 바뀌지 않았다 ────────────────────────────
    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_holdings_still_returns_none_on_reject(self, status):
        """`get_holdings` 는 `_balance_body` 를 지나지 않는다 — 규약 그대로 `None`."""
        b = _broker(status, {"message": "forbidden"})
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_holdings_empty_list_still_means_zero(self):
        b = _broker(200, [])
        assert await b.get_holdings() == []

    # ── ⑺ 한 벌을 그대로 쓰는가 (사본을 만들면 빨강) ───────────────
    def test_adapter_uses_the_shared_helper(self):
        src = inspect.getsource(AlpacaBroker._balance_body)
        assert "http_reject_error(" in src, "한 벌을 안 쓴다"
        assert "raise RuntimeError(" not in src, "거절 자리에 사본을 만들었다"

    def test_helper_is_imported_from_the_one_place(self):
        from app.adapters.http_reject_kind import http_reject_error as canonical
        assert alpaca_mod.http_reject_error is canonical

    def test_auth_status_set_is_not_widened_here(self):
        """401·403 ⟪둘⟫ 을 이 어댑터가 혼자 넓히지 않았다."""
        from app.adapters.http_reject_kind import AUTH_REJECT_STATUS
        assert AUTH_REJECT_STATUS == frozenset({401, 403})

    # ── 실자금 주문 경로 0줄 ────────────────────────────────────────
    def test_live_order_path_untouched(self):
        for name in ("buy", "sell", "modify_order", "cancel_order"):
            assert hasattr(AlpacaBroker, name)
        for name in ("buy", "sell"):
            assert "http_reject_error" not in inspect.getsource(
                getattr(AlpacaBroker, name))
