# -*- coding: utf-8 -*-
"""증권사가 키를 거절한 계좌를 [시작] 했을 때, 그것을 «누르는 순간» 말한다 (2026-10-04).

★고객이 겪던 일(소스로 셌다 · 추측 0건)★
`RuntimeInstance._init_broker` 는 인증 검증(`_validate_broker_cached` → `get_balance`
1회)이 실패하면 `status="error"` + `last_error` 를 적고 **예외 없이** 돌아온다.
그런데 `start_instance` 의 「시작 실패」 갈래는 `rt.broker is None` 일 때만 들어가고,
이 회는 어댑터가 **만들어져 있다** — 그래서 그 갈래로 영영 들어가지 않고,
바로 아래 `rt.status = "running"` 이 그 error 를 덮고 `clear_start_failure` 가 사유까지
지운다. DB 는 running, 응답은 `{"status": "started"}` 였다.
⟹ 고객은 **키가 거절된 계좌를 「가동중」 으로** 보고, 주문이 전부 거절될 때까지
   그 사실을 알 길이 없었다(§178 가짜 성공).

여기서 고정하는 것:
  ⑴ 검증이 거절된 회에만 말한다 — 통한 회에는 빈 칸을 만들어 보내지 않는다.
  ⑵ 증권사가 한 말을 **그대로** 옮기고, 키·URL 은 한 글자도 싣지 않는다.
  ⑶ ★시작을 막지 않는다★ 이 거절은 다시 물으면 통할 수 있다(호출 제한·일시 장애).
     `status` 는 그대로 "started" 다 — 켠 것은 켰다.
  ⑷ `start_instance` 가 실제로 그 한 줄을 실어 보낸다(함수만 있고 안 불리면 0건이다).
  ⑸ 장 마감 쪽지와 **함께** 실린다 — 하나가 다른 하나를 지우지 않는다.
"""
from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from app.services.instance_manager import (
    BROKER_AUTH_FAIL_LEAD,
    BROKER_REASON_LEAD,
    broker_auth_error_text,
    broker_auth_start_note,
)


# ── ⑴⑵ 무엇을 말하는가 ──────────────────────────────────────────────────────

class TestWhatItSays:
    def test_says_nothing_when_validation_passed(self):
        """§178 — 통한 회에 「정상입니다」 라고 바꿔 적지 않는다."""
        assert broker_auth_start_note("", failed=False) is None
        assert broker_auth_start_note("아무 말", failed=False) is None

    def test_speaks_even_when_the_reason_is_empty(self):
        """사유 문구가 정제 뒤 비어도 «거절이었다» 는 것은 말한다."""
        note = broker_auth_start_note("", failed=True)
        assert note and "증권사 인증 확인에 실패" in note
        # 모르는 사유를 지어내지 않는다.
        assert BROKER_REASON_LEAD not in note

    def test_carries_the_brokers_own_words(self):
        note = broker_auth_start_note("모의투자 미신청 계좌입니다", failed=True)
        assert note is not None
        assert f"{BROKER_REASON_LEAD}: 모의투자 미신청 계좌입니다" in note

    def test_it_does_not_claim_trading_already_failed(self):
        """★넓혀 말하지 않는다★ 주문이 나갔는지는 이 자리에서 모른다."""
        note = broker_auth_start_note("x", failed=True)
        assert note is not None
        assert "거절될 수 있습니다" in note      # 가능성으로 말한다
        assert "거절되었습니다" not in note

    def test_it_points_at_what_the_customer_can_fix(self):
        note = broker_auth_start_note("x", failed=True)
        assert note is not None
        assert "IP" in note and "키" in note

    def test_last_error_keeps_the_old_sentence_verbatim(self):
        """종전 `last_error` 문장을 한 글자도 바꾸지 않는다 — 사유는 뒤에 붙는다."""
        assert broker_auth_error_text("") == BROKER_AUTH_FAIL_LEAD
        assert broker_auth_error_text(None) == BROKER_AUTH_FAIL_LEAD
        got = broker_auth_error_text("IP 미등록")
        assert got.startswith(BROKER_AUTH_FAIL_LEAD)
        assert got.endswith("IP 미등록")


# ── ⑵ 키를 싣지 않는다 ──────────────────────────────────────────────────────

def _rt(broker_type="hantu"):
    from app.services.instance_manager import RuntimeInstance
    return RuntimeInstance(
        db_id=1, user_id=1, name="t", broker_type=broker_type, account_no="1",
        is_mock=False, api_key="k", api_secret="s", config={},
    )


class TestItNeverCarriesSecrets:
    @pytest.mark.asyncio
    async def test_validate_strips_url_and_long_tokens(self):
        """`safe_error_detail` 한 벌이 지운다 — 사유에 키가 섞여 나올 수 있다."""
        rt = _rt()
        secret = "PSabcdefghijklmnopqrstuvwxyz0123456789"

        async def _boom():
            raise RuntimeError(
                f"auth failed https://openapi.koreainvestment.com/oauth2 appkey={secret}"
            )

        broker = MagicMock()
        broker.get_balance = _boom
        rt.broker = broker

        assert await rt._validate_broker_cached() is False
        assert rt.broker_auth_failed is True
        assert secret not in rt.broker_auth_detail
        assert "https://" not in rt.broker_auth_detail
        assert "auth failed" in rt.broker_auth_detail

    @pytest.mark.asyncio
    async def test_passing_validation_clears_an_old_reason(self):
        """60초 뒤 다시 물어 통하면 지난 거절을 들고 있지 않는다."""
        rt = _rt()
        rt.broker_auth_detail = "지난 거절"
        rt.broker_auth_failed = True

        async def _ok():
            return {}

        broker = MagicMock()
        broker.get_balance = _ok
        rt.broker = broker
        rt._broker_valid_until = 0.0

        assert await rt._validate_broker_cached() is True
        assert rt.broker_auth_detail == ""
        assert rt.broker_auth_failed is False

    def test_the_token_pattern_is_a_word_boundary_not_a_backspace(self):
        """★이 자리가 2026-10-04 까지 헛돌고 있었다 — 빨강으로 먼저 봤다★

        `_TOKEN_RE` 양 끝에 단어 경계(`\\b`)가 아니라 **바이트 0x08(백스페이스)**
        둘이 박혀 있었다. 예외 문구에 0x08 이 들어오는 일은 없으니 그 정규식은
        ⟪무엇과도 안 맞았고⟫, `safe_error_detail` 은 URL 만 지우고 ★App Key·
        Secret 같은 긴 토큰을 한 글자도 지우지 않았다★ — 제 docstring 이
        「키는 한 글자도 내보내지 않는다」고 적어 둔 그 일을 안 하고 있었다.
        """
        from app.services.instance_open_orders import _TOKEN_RE, safe_error_detail

        assert "\x08" not in _TOKEN_RE.pattern
        key = "PSabcdefghijklmnopqrstuvwxyz0123456789"
        assert _TOKEN_RE.findall(f"appkey={key}")       # 실제로 맞는다
        got = safe_error_detail(RuntimeError(f"auth failed appkey={key}"))
        assert key not in got
        # 짧은 사유는 한 글자도 안 깎인다(증권사가 한 말을 그대로 옮긴다).
        assert safe_error_detail(RuntimeError("error_code=4 invalid key")) == \
            "error_code=4 invalid key"

    @pytest.mark.asyncio
    async def test_missing_adapter_is_a_different_illness(self):
        """어댑터가 0개인 회는 `start_instance` 가 제 문장으로 말한다 — 겹쳐 말하지 않는다."""
        rt = _rt("ibkr")
        rt.broker = None
        assert await rt._validate_broker_cached() is False
        assert rt.broker_auth_failed is False


# ── ⑶⑷⑸ 실제로 응답에 실리는가 ─────────────────────────────────────────────

class _DB:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


def _rt_factory(*, auth_failed: bool, detail: str):
    class _RT:
        """엔진은 띄우지 않되 `start_instance` 가 기대하는 모양만 갖춘다."""

        def __init__(self, **_kw):
            self.broker = object()
            self.is_mock = False
            self.status = "stopped"
            self._task = None
            self.broker_auth_failed = auth_failed
            self.broker_auth_detail = detail

        async def _init_broker(self):
            return None

        async def _run_loop(self):
            await asyncio.sleep(0)

    return _RT


@pytest.fixture
def mgr():
    from app.services.instance_manager import instance_manager
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    getattr(instance_manager, "_op_locks", {}).clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)
    getattr(instance_manager, "_op_locks", {}).clear()


def _inst(iid=771):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = 1
    inst.status = "stopped"
    inst.config = {}
    return inst


async def _start(mgr, *, auth_failed, detail, market=None):
    inst = _inst()
    with patch.object(mgr, "_get_owned", return_value=inst), \
         patch("app.services.instance_manager.is_account_locked", return_value=False), \
         patch("app.services.instance_manager.RuntimeInstance",
               _rt_factory(auth_failed=auth_failed, detail=detail)), \
         patch("app.services.instance_manager.market_closed_start_note",
               return_value=market):
        return await mgr.start_instance(_DB(), inst.id, 1)


class TestStartInstanceCarriesTheNote:
    @pytest.mark.asyncio
    async def test_rejected_key_carries_the_note_but_still_starts(self, mgr):
        res = await _start(mgr, auth_failed=True, detail="모의투자 미신청 계좌")
        # ★막지 않는다★ 다시 물으면 통할 수 있는 거절이다.
        assert res["status"] == "started"
        assert "증권사 인증 확인에 실패" in res["auth_note"]
        assert "모의투자 미신청 계좌" in res["auth_note"]

    @pytest.mark.asyncio
    async def test_valid_key_carries_nothing(self, mgr):
        """빈 칸을 만들어 보내지 않는다."""
        res = await _start(mgr, auth_failed=False, detail="")
        assert res["status"] == "started"
        assert "auth_note" not in res

    @pytest.mark.asyncio
    async def test_both_notes_ride_together(self, mgr):
        """장 마감 뒤에 키가 거절된 계좌 — 하나가 다른 하나를 지우지 않는다."""
        res = await _start(mgr, auth_failed=True, detail="IP 미등록",
                           market={"state": "closed", "note": "곧 끝납니다"})
        assert res["status"] == "started"
        assert "IP 미등록" in res["auth_note"]
        assert res["market_note"] == "곧 끝납니다"
        assert res["market_state"] == "closed"
