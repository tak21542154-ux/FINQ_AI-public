"""키움 잔고 조회 — ⟪증권사가 자격증명을 거절한 회⟫ 만 `auth` 로 올린다.

세는 것 ::
  ⑴ 401·403 ⇒ `BrokerAuthError` 이고 `upstream_error_kind` 가 `auth` 라 한다
      (그 한 줄이 계좌 목록의 ⚠ 를 세우는 잣대다 — `_sync_one`).
  ⑵ 그 밖의 실패(500·502·429·상태 없음) ⇒ 종전대로 `RuntimeError` 이고
      `auth` 가 ★아니다★ — 멀쩡한 계좌에 없는 병을 적지 않는다(§178).
  ⑶ 200 + `return_code` 거절은 ★한 바이트도 안 바뀐다★ — 어느 값이 자격증명
      거절인지 이 저장소에 적힌 것이 0건이다(추측 금지 · BACKLOG ㊁⁷⑴).
  ⑷ 고객이 읽는 문구는 갈래와 무관하게 종전 그대로다.
  ⑸ 성공 회·모의 회는 이 판정을 한 줄도 지나지 않는다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.kiwoom_broker import KiwoomBroker
from app.adapters.http_reject_kind import AUTH_REJECT_STATUS, http_reject_error
from app.brokers.base import BrokerAuthError
from app.services.upstream_error_text import upstream_error_kind


def _broker(status, body):
    b = KiwoomBroker(is_mock=False)
    res = MagicMock()
    res.status_code = status
    if body is None:
        res.json.side_effect = ValueError("not json")
    else:
        res.json.return_value = body
    b.client = AsyncMock()
    b.client.post = AsyncMock(return_value=res)
    return b


class TestKiwoomBalanceAuthReject:
    # ── ⑴ 자격증명 거절 둘 ──────────────────────────────────────────
    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_raises_broker_auth_error(self, status):
        b = _broker(status, {"return_msg": "유효하지 않은 인증 정보입니다"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "유효하지 않은 인증 정보입니다" in str(ei.value)

    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_is_read_as_auth_by_the_list_gate(self, status):
        """★목록의 ⚠ 를 세우는 그 한 줄로 센다★ 클래스 이름만 보는 잣대다."""
        b = _broker(status, {"return_msg": "앱키가 폐기되었습니다"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert upstream_error_kind(ei.value) == "auth"

    # ── ⑵ 가릴 근거가 없는 회는 종전 그대로 ──────────────────────────
    @pytest.mark.parametrize("status", [429, 500, 502, 503, None])
    @pytest.mark.asyncio
    async def test_other_failures_stay_runtime_error(self, status):
        b = _broker(status, None)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert upstream_error_kind(ei.value) != "auth"

    @pytest.mark.asyncio
    async def test_status_missing_is_not_auth(self):
        """상태를 못 읽은 회(⟪모른다⟫)를 「키를 확인하세요」 로 말하지 않는다."""
        b = KiwoomBroker(is_mock=False)
        res = MagicMock()
        del res.status_code
        res.json.return_value = {}
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=res)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert "응답에 없음" in str(ei.value)

    # ── ⑶ 200 + return_code 는 손대지 않았다 ────────────────────────
    @pytest.mark.asyncio
    async def test_return_code_reject_unchanged(self):
        b = _broker(200, {"return_code": 3, "return_msg": "조회할 자료가 없습니다"})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert "return_code=3" in str(ei.value)

    # ── ⑷ 고객이 읽는 문구는 갈래와 무관하다 ────────────────────────
    @pytest.mark.asyncio
    async def test_message_shape_is_identical_across_kinds(self):
        for status in (401, 500):
            b = _broker(status, {"return_msg": "사유 하나"})
            with pytest.raises(Exception) as ei:
                await b.get_balance()
            assert str(ei.value) == f"키움 잔고 조회 실패 — 사유 하나 (HTTP {status})"

    @pytest.mark.asyncio
    async def test_reason_text_is_broker_words_only(self):
        """본문의 계좌 숫자는 사유에 실리지 않는다(종전 규약 그대로)."""
        b = _broker(403, {"return_msg": "권한 없음", "available_cash": 464_550_000})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "464550000" not in str(ei.value)

    # ── ⑸ 통한 회·모의 회는 이 판정을 지나지 않는다 ──────────────────
    @pytest.mark.asyncio
    async def test_success_untouched(self):
        b = _broker(200, {"return_code": 0, "total_asset": 7000,
                          "available_cash": 3000})
        bal = await b.get_balance()
        assert bal.total_asset == 7000
        assert bal.available_cash == 3000

    @pytest.mark.asyncio
    async def test_mock_untouched(self):
        b = KiwoomBroker(is_mock=True)
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=AssertionError("모의는 HTTP 를 치지 않는다"))
        bal = await b.get_balance()
        assert bal.available_cash == 10_000_000.0


class TestHttpRejectKindOneCopy:
    """한 벌 자체를 센다 — 넓히려면 근거를 먼저 적게 하려고 둘을 못 박는다."""

    def test_auth_statuses_are_exactly_two(self):
        assert AUTH_REJECT_STATUS == frozenset({401, 403})

    def test_returns_not_raises(self):
        out = http_reject_error("문구", 401)
        assert isinstance(out, BrokerAuthError)
        assert str(out) == "문구"

    def test_unknown_status_is_runtime_error(self):
        out = http_reject_error("문구", None)
        assert isinstance(out, RuntimeError)
        assert not isinstance(out, BrokerAuthError)

    def test_kiwoom_balance_uses_the_one_copy(self):
        """화면 한 줄이 걸린 배선이다 — 어댑터가 사본을 만들면 빨강이다."""
        import inspect
        from app.adapters import kiwoom_broker as mod
        src = inspect.getsource(mod.KiwoomBroker._balance_body)
        assert "http_reject_error(" in src
        assert "raise RuntimeError(" not in src
