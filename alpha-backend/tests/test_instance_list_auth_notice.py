# -*- coding: utf-8 -*-
"""증권사가 키를 거절한 계좌를, ★목록만 보는 회에도★ 그렇게 말한다 (2026-10-04).

★고객이 겪던 일(소스로 셌다 · 추측 0건)★
`broker_auth_start_note`(`ef6340c4c`)는 [시작] 을 누른 **그 순간의 응답**에만 실린다.
그 토스트를 흘려보낸 고객, 또는 앱을 새로 열어 ★계좌 목록만 보는★ 고객에게는
«증권사가 이 계좌의 키를 거절했다» 가 닿는 자리가 ★0곳★ 이었다 —
`_init_broker` 가 적는 `status="error"`·`last_error` 는 바로 아래
`rt.status = "running"` 에 덮여 ★아무도 읽지 않는 값★ 이고, 목록 라우트가
내려주는 칸(`instances._to_response`)을 세어 보니 사유를 적을 자리는
`stop_notice` ★한 곳★ 이었다(PC `⚠ {inst.stopNotice}` · 폰 `⚠ {inst.stop_notice}`).
⟹ 고객은 주문이 전부 거절될 때까지 그 계좌를 「가동중」 으로 보았다(§178 가짜 성공).

여기서 고정하는 것:
  ⑴ 거절된 회에만 말한다 — 통한 회·정지된 계좌(런타임 없음)는 ★0글자★.
  ⑵ [시작] 토스트와 ★한 글자도 같은 문장★ 이다(새 문장 0줄).
  ⑶ 키·URL 을 한 글자도 싣지 않는다.
  ⑷ ★종전 넷이 이긴다★ 정지/시작 실패·코인 봇·서버 정정 쪽지가 있으면 그 문장이
     그대로 간다 — 종전 회의 `stop_notice` 는 0글자 바뀜.
  ⑸ 목록 라우트가 실제로 그 한 줄을 실어 보낸다(함수만 있고 안 불리면 0건이다).
"""
from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from app.services.instance_manager import (
    BROKER_REASON_LEAD,
    broker_auth_start_note,
    instance_stop_notice,
)


@pytest.fixture
def mgr():
    from app.services.instance_manager import instance_manager
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)


def _rt(*, failed: bool, detail: str = ""):
    rt = MagicMock()
    rt.broker_auth_failed = failed
    rt.broker_auth_detail = detail
    rt.status = "running"
    return rt


# ── ⑴⑵⑶ 런타임을 읽어 한 줄을 만드는 자리 ─────────────────────────────────

class TestRuntimeAuthNote:
    def test_silent_when_no_runtime(self, mgr):
        """정지된 계좌는 `_runtime.pop()` 되어 있다 — 낡은 사유를 들고 있지 않는다."""
        assert mgr.get_runtime_auth_note(901) == ""

    def test_silent_when_validation_passed(self, mgr):
        """§178 — 통한 회에 「정상입니다」 라고 바꿔 적지 않는다."""
        mgr._runtime[901] = _rt(failed=False, detail="지난 거절")
        assert mgr.get_runtime_auth_note(901) == ""

    def test_speaks_when_broker_rejected_the_key(self, mgr):
        mgr._runtime[901] = _rt(failed=True, detail="모의투자 미신청 계좌입니다")
        note = mgr.get_runtime_auth_note(901)
        assert "증권사 인증 확인에 실패" in note
        assert f"{BROKER_REASON_LEAD}: 모의투자 미신청 계좌입니다" in note

    def test_it_is_the_same_sentence_as_the_start_toast(self, mgr):
        """★새 문장 0줄★ — 켠 직후 읽은 문장과 목록에서 읽는 문장이 같아야 한다."""
        detail = "EGW00123 : 기간이 만료된 token 입니다"
        mgr._runtime[901] = _rt(failed=True, detail=detail)
        assert mgr.get_runtime_auth_note(901) == broker_auth_start_note(detail, failed=True)

    def test_speaks_even_when_the_reason_is_empty(self, mgr):
        mgr._runtime[901] = _rt(failed=True, detail="")
        note = mgr.get_runtime_auth_note(901)
        assert "증권사 인증 확인에 실패" in note
        # 모르는 사유를 지어내지 않는다.
        assert BROKER_REASON_LEAD not in note

    def test_it_carries_no_key_and_no_url(self, mgr):
        """사유 정제는 `safe_error_detail` 이 하지만, 이 자리가 그것을 되돌리지 않는다."""
        mgr._runtime[901] = _rt(failed=True, detail="인증 실패")
        note = mgr.get_runtime_auth_note(901)
        assert "https://" not in note and "appkey" not in note.lower()

    def test_a_runtime_without_the_fields_is_silent(self, mgr):
        """구버전 런타임 객체(칸 없음)에서 터지지 않고 침묵한다."""
        class _Bare:
            status = "running"
        mgr._runtime[901] = _Bare()
        assert mgr.get_runtime_auth_note(901) == ""


# ── ⑷ 종전 넷이 이긴다 ──────────────────────────────────────────────────────

def _plain_inst():
    inst = MagicMock()
    inst.config = {}
    inst.status = "running"
    return inst


class TestNoticeOrder:
    def test_no_auth_note_means_zero_change(self):
        """다른 호출자(인자 없음)는 종전과 한 글자도 같다."""
        inst = _plain_inst()
        assert instance_stop_notice(inst) == ""
        assert instance_stop_notice(inst, "") == ""
        assert instance_stop_notice(inst, None) == ""

    def test_auth_note_fills_an_empty_slot(self):
        inst = _plain_inst()
        assert instance_stop_notice(inst, "증권사 인증 확인에 실패했습니다") == (
            "증권사 인증 확인에 실패했습니다"
        )

    def test_whitespace_only_note_is_not_a_notice(self):
        assert instance_stop_notice(_plain_inst(), "   \n ") == ""

    @pytest.mark.parametrize("earlier", [
        "sniper_stop_failure_notice",
        "stop_failure_notice",
        "start_failure_notice",
        "system_stop_notice",
    ])
    def test_the_four_existing_notices_win(self, earlier):
        """★켜져는 있다★ 가 «안 멈췄다/안 떴다» 를 밀어내지 않는다."""
        inst = _plain_inst()
        with patch(f"app.services.instance_manager.{earlier}", return_value="종전 문장"):
            assert instance_stop_notice(inst, "증권사 인증 확인에 실패했습니다") == "종전 문장"


# ── ⑸ 목록 라우트가 실제로 싣는가 ───────────────────────────────────────────

def _db_inst(iid=901):
    inst = MagicMock()
    inst.id = iid
    inst.config = {}
    inst.status = "running"
    inst.instance_strategies = []
    inst.created_at = None
    return inst


class TestListRouteWiring:
    def test_list_response_carries_the_auth_note(self, mgr):
        from app.api.routes.instances import _to_response
        mgr._runtime[901] = _rt(failed=True, detail="모의투자 미신청 계좌입니다")
        body = _to_response(_db_inst(901))
        assert "증권사 인증 확인에 실패" in body["stop_notice"]
        assert f"{BROKER_REASON_LEAD}: 모의투자 미신청 계좌입니다" in body["stop_notice"]

    def test_list_response_is_silent_when_validation_passed(self, mgr):
        from app.api.routes.instances import _to_response
        mgr._runtime[901] = _rt(failed=False)
        assert _to_response(_db_inst(901))["stop_notice"] == ""

    def test_list_response_has_no_new_column(self, mgr):
        """★새 칸 0개★ 프론트가 이미 그리는 `stop_notice` 한 곳으로만 간다."""
        from app.api.routes.instances import _to_response
        mgr._runtime[901] = _rt(failed=True, detail="인증 실패")
        body = _to_response(_db_inst(901))
        assert not [k for k in body if "auth" in k]
