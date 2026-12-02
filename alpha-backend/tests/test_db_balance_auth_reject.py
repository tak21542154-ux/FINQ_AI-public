"""DB금융투자 잔고 조회 — ⟪증권사가 자격증명을 거절한 회⟫ 만 `auth` 로 올린다.

조각 `ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊂¹`(2026-10-14) — 한투 `c2edfb7c6` · 키움 `ab3251a59` 가
닫은 자리의 ★DB금융투자 몫★ 이다.

세는 것 ::
  ⑴ 401·403 ⇒ `BrokerAuthError` 이고 `upstream_error_kind` 가 `auth` 라 한다
      (그 한 줄이 계좌 목록의 ⚠ 를 세우는 잣대다 — `_sync_one`).
  ⑵ 그 밖의 실패(429·500·502·503·상태 없음) ⇒ 종전대로 `RuntimeError` 이고
      `auth` 가 ★아니다★ — 멀쩡한 계좌에 없는 병을 적지 않는다(§178).
  ⑶ 200 + `rt_cd` 거절은 ★한 바이트도 안 바뀐다★ — DB금융투자 게이트웨이의
      어느 `msg_cd` 가 자격증명 거절인지 이 저장소에 적힌 것이 0건이다.
  ⑷ 고객이 읽는 문구는 갈래와 무관하게 종전 그대로다.
  ⑸ 성공한 회는 이 판정을 한 줄도 지나지 않는다.
  ⑹ 어댑터가 ★한 벌을 그대로 쓰는가★ 를 소스로 센다(사본을 만들면 빨강).
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.db_broker import DBBroker
from app.brokers.base import BrokerAuthError
from app.services.upstream_error_text import upstream_error_kind


def _ok_body() -> dict:
    return {"rt_cd": "0", "output2": [{
        "tot_evlu_amt": "464550000", "dnca_tot_amt": "464550000",
        "scts_evlu_amt": "0", "evlu_pfls_smtl_amt": "0"}]}


def _broker(status, body, *, raise_json: bool = False) -> DBBroker:
    b = DBBroker(is_mock=False)
    b.token = "tok"
    b.app_key = "ak"
    b.app_secret = "as"
    b.account_no = "1234567801"
    res = MagicMock()
    res.status_code = status
    if raise_json:
        res.json.side_effect = ValueError("not json")
    else:
        res.json.return_value = body
    b.client = AsyncMock()
    b.client.get = AsyncMock(return_value=res)
    return b


class TestDBBalanceAuthReject:
    # ── ⑴ 자격증명 거절 둘 ──────────────────────────────────────────
    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_raises_broker_auth_error(self, status):
        b = _broker(status, {"msg1": "유효하지 않은 token 입니다."})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "유효하지 않은 token 입니다." in str(ei.value)

    @pytest.mark.parametrize("status", [401, 403])
    @pytest.mark.asyncio
    async def test_auth_reject_is_read_as_auth_by_the_list_gate(self, status):
        """★목록의 ⚠ 를 세우는 그 한 줄로 센다★ 클래스 이름만 보는 잣대다."""
        b = _broker(status, {"msg1": "앱키가 폐기되었습니다"})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert upstream_error_kind(ei.value) == "auth"

    # ── ⑵ 가릴 근거가 없는 회는 종전 그대로 ──────────────────────────
    @pytest.mark.parametrize("status", [429, 500, 502, 503])
    @pytest.mark.asyncio
    async def test_other_failures_stay_runtime_error(self, status):
        b = _broker(status, None, raise_json=True)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert upstream_error_kind(ei.value) != "auth"

    @pytest.mark.asyncio
    async def test_status_missing_is_not_auth(self):
        """상태를 못 읽은 회(⟪모른다⟫)를 「키를 확인하세요」 로 말하지 않는다."""
        b = _broker(200, _ok_body())
        res = MagicMock()
        del res.status_code
        res.json.return_value = _ok_body()
        b.client.get = AsyncMock(return_value=res)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert "응답에 없음" in str(ei.value)

    # ── ⑶ 200 + rt_cd 는 손대지 않았다 ──────────────────────────────
    @pytest.mark.asyncio
    async def test_rt_cd_reject_unchanged(self):
        b = _broker(200, {"rt_cd": "1", "msg_cd": "EGW00121",
                          "msg1": "유효하지 않은 token 입니다."})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert upstream_error_kind(ei.value) != "auth"
        assert "rt_cd='1'" in str(ei.value)

    # ── ⑷ 고객이 읽는 문구는 갈래와 무관하다 ────────────────────────
    @pytest.mark.asyncio
    async def test_message_shape_is_identical_across_kinds(self):
        for status in (401, 500):
            b = _broker(status, {"msg1": "사유 하나"})
            with pytest.raises(Exception) as ei:
                await b.get_balance()
            assert str(ei.value) == (
                f"DB금융투자 잔고 조회 실패 — 사유 하나 (HTTP {status})")

    @pytest.mark.asyncio
    async def test_reason_text_is_broker_words_only(self):
        """본문의 계좌 숫자는 사유에 실리지 않는다(종전 규약 그대로)."""
        b = _broker(403, {"msg1": "권한이 없습니다.",
                          "output2": [{"dnca_tot_amt": "464550000"}]})
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert "464550000" not in str(ei.value)
        assert "권한이 없습니다." in str(ei.value)

    # ── ⑸ 통한 회는 이 판정을 지나지 않는다 ─────────────────────────
    @pytest.mark.asyncio
    async def test_success_untouched(self):
        b = _broker(200, _ok_body())
        bal = await b.get_balance()
        assert bal.total_asset == 464_550_000.0
        assert bal.available_cash == 464_550_000.0


class TestDBBalanceUsesTheOneCopy:
    """화면 한 줄이 걸린 배선이다 — 어댑터가 사본을 만들면 빨강이다."""

    def test_db_balance_body_uses_the_one_copy(self):
        import inspect
        from app.adapters import db_broker as mod
        src = inspect.getsource(mod.DBBroker._balance_body)
        assert "http_reject_error(" in src
        assert "raise RuntimeError(" not in src

    def test_kiwoom_still_uses_the_one_copy(self):
        """한 벌을 쓰는 어댑터가 ⟪둘⟫ 임을 못 박는다 — 하나가 빠지면 빨강."""
        import inspect
        from app.adapters import kiwoom_broker as kmod
        assert "http_reject_error(" in inspect.getsource(
            kmod.KiwoomBroker._balance_body)
