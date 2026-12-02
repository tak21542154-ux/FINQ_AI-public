# -*- coding: utf-8 -*-
"""LS증권(이베스트) 잔고 조회 — ⟪증권사가 자격증명을 거절한 회⟫ 만 `auth` 로 올린다.

조각 `ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊂²`(2026-10-14) — 한투 `c2edfb7c6` · 키움 `ab3251a59` ·
DB금융투자 `64281d681` 이 닫은 자리의 ★LS증권 몫★ 이다.

세는 것 ::
  ⑴ 401·403 ⇒ `BrokerAuthError` 이고 `upstream_error_kind` 가 `auth` 라 한다
      (그 한 줄이 계좌 목록의 ⚠ 를 세우는 잣대다 — `_sync_one`).
  ⑵ 그 밖의 실패(400·429·500·502·503·상태 없음) ⇒ 종전대로 `RuntimeError` 이고
      `auth` 가 ★아니다★ — 멀쩡한 계좌에 없는 병을 적지 않는다(§178).
  ⑶ 200 으로 받은 거절(요약 블록 없음)은 ★한 바이트도 안 바뀐다★ — LS 게이트웨이의
      어느 `rsp_cd` 가 자격증명 거절인지 이 저장소에 적힌 것이 0건이다.
  ⑷ 고객이 읽는 문구는 갈래와 무관하게 종전 그대로다.
  ⑸ 성공한 회는 이 판정을 한 줄도 지나지 않는다.
  ⑹ 보유 목록(`get_holdings`)은 0줄 바뀌지 않았다 — 거절은 여전히 `None` 이다.
  ⑺ 어댑터가 ★한 벌을 그대로 쓰는가★ 를 소스로 센다(사본을 만들면 빨강).
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.ebest_broker import EbestBroker
from app.brokers.base import BrokerAuthError
from app.services.upstream_error_text import upstream_error_kind


OK_BODY = {
    "CSPAQ12200OutBlock2": {
        "TotAmt": 10000000, "MnyOrdAbleAmt": 5000000,
        "BalEvalAmt": 5000000, "EvalPnlAmt": 200000, "EvalPnlRt": 4.0,
    }
}


def _res(status, body, *, json_raises: bool = False):
    res = MagicMock()
    res.status_code = status
    if json_raises:
        res.json.side_effect = ValueError("not json")
    else:
        res.json.return_value = body
    return res


def _broker(status, body, **kw) -> EbestBroker:
    b = EbestBroker(is_mock=False)
    b.token = "tok"
    b.app_key = "ak"
    b.app_secret = "as"
    b.account_no = "5555555501"
    b.client = AsyncMock()
    b.client.post = AsyncMock(return_value=_res(status, body, **kw))
    return b


class TestEbestBalanceAuthReject:
    # ── ⑴ 자격증명 거절 둘 ──────────────────────────────────────────
    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_raises_broker_auth_error(self, status):
        b = _broker(status, {"rsp_msg": "유효하지 않은 토큰입니다"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "유효하지 않은 토큰입니다" in str(ei.value)

    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_is_read_as_auth_by_the_list_gate(self, status):
        """★목록의 ⚠ 를 세우는 그 한 줄로 센다★ 클래스 이름만 보는 잣대다."""
        b = _broker(status, {"rsp_msg": "앱키가 폐기되었습니다"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert upstream_error_kind(ei.value) == "auth"

    # ── ⑵ 가릴 근거가 없는 회는 종전 그대로 ──────────────────────────
    @pytest.mark.parametrize("status", [400, 429, 500, 502, 503])
    @pytest.mark.asyncio
    async def test_other_failures_stay_runtime_error(self, status):
        b = _broker(status, None, json_raises=True)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert upstream_error_kind(ei.value) != "auth"

    @pytest.mark.asyncio
    async def test_status_missing_is_not_auth(self):
        """상태를 못 읽은 회(⟪모른다⟫)를 「키를 확인하세요」 로 말하지 않는다."""
        b = _broker(200, OK_BODY)
        res = MagicMock()
        del res.status_code
        res.json.return_value = OK_BODY
        b.client.post = AsyncMock(return_value=res)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert "응답에 없음" in str(ei.value)

    # ── ⑶ 200 으로 받은 거절은 손대지 않았다 ────────────────────────
    @pytest.mark.asyncio
    async def test_200_reject_unchanged(self):
        b = _broker(200, {"rsp_cd": "IGW00121", "rsp_msg": "유효하지 않은 토큰입니다"})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert upstream_error_kind(ei.value) != "auth"
        assert "CSPAQ12200OutBlock2" in str(ei.value)

    # ── ⑷ 고객이 읽는 문구는 갈래와 무관하다 ────────────────────────
    @pytest.mark.asyncio
    async def test_message_shape_is_identical_across_kinds(self):
        for status in (401, 500):
            b = _broker(status, {"rsp_msg": "사유 하나"})
            with pytest.raises(Exception) as ei:
                await b.get_balance()
            assert str(ei.value) == (
                f"LS증권 잔고 조회 실패 — 사유 하나 (HTTP {status})")

    @pytest.mark.asyncio
    async def test_reason_text_is_broker_words_only(self):
        """본문의 계좌 숫자는 사유에 실리지 않는다(종전 규약 그대로)."""
        b = _broker(403, {"rsp_msg": "권한이 없습니다.",
                          "CSPAQ12200OutBlock2": {"TotAmt": 464550000}})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "464550000" not in str(ei.value)
        assert "권한이 없습니다." in str(ei.value)

    # ── ⑸ 통한 회는 이 판정을 지나지 않는다 ─────────────────────────
    @pytest.mark.asyncio
    async def test_success_untouched(self):
        b = _broker(200, OK_BODY)
        bal = await b.get_balance()
        assert bal.total_asset == 10_000_000.0
        assert bal.available_cash == 5_000_000.0

    # ── ⑹ 보유 목록은 0줄 바뀌지 않았다 ─────────────────────────────
    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_holdings_still_returns_none_not_raises(self, status):
        """`get_holdings` 는 `_balance_body` 를 지나지 않는다 — 종전대로 `None`."""
        b = _broker(status, {"rsp_msg": "유효하지 않은 토큰입니다"})
        assert await b.get_holdings() is None


class TestEbestBalanceUsesTheOneCopy:
    """화면 한 줄이 걸린 배선이다 — 어댑터가 사본을 만들면 빨강이다."""

    def test_ebest_balance_body_uses_the_one_copy(self):
        import inspect
        from app.adapters import ebest_broker as mod
        src = inspect.getsource(mod.EbestBroker._balance_body)
        assert "http_reject_error(" in src
        assert "raise RuntimeError(" not in src

    def test_three_adapters_use_the_one_copy(self):
        """한 벌을 쓰는 어댑터가 ⟪셋⟫ 임을 못 박는다 — 하나가 빠지면 빨강."""
        import inspect
        from app.adapters import kiwoom_broker as kmod
        from app.adapters import db_broker as dmod
        assert "http_reject_error(" in inspect.getsource(
            kmod.KiwoomBroker._balance_body)
        assert "http_reject_error(" in inspect.getsource(
            dmod.DBBroker._balance_body)
