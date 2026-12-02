# -*- coding: utf-8 -*-
"""고객이 끈 「목표 도달 알림」·「손절 알림」 이 **아무것도 안 끄고 있었다.**

★무엇이 있었나(2026-09-19 · 소스로 셌다 · BACKLOG ˢⁿᵖ-b′³ᵃ³)★
폰 「설정 → 알림 설정」 에는 토글이 다섯이다(`alpha-mobile/app/settings.tsx:775~805` ·
백엔드 `push.DEFAULT_PREFS`). 그런데 **보내는 쪽이 쓰는 이름은 셋**뿐이었다 —
`app/**` 전수에서 `target`·`stop_loss` 를 카테고리로 넘기는 발송자가 **0곳**.
예약매매 익절·손절 청산 푸시는 전부 기본값 `execution`(「체결 알림」)으로 나갔다.

즉 고객이 「손절 알림」 을 꺼도 손절 청산 푸시는 그대로 왔고, 「목표 도달 알림」 을
꺼도 익절 푸시는 그대로 왔다 — 토글이 제 이름의 일을 하나도 안 했다(§178).

★이 시험이 깨지면★ 그 토글이 다시 빈 스위치로 돌아갔다는 뜻이다.

★일부러 안 옮긴 사유도 못박는다★ `trailing_stop`·`close_time`·`auto_hold_floor` 는
「손절」도 「목표 도달」도 아니라서 종전 그대로 「체결 알림」이다. 이름만 보고
옮기면 고객이 끈 적 없는 토글로 알림이 사라진다.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

from app.api.routes.push import DEFAULT_PREFS
from app.services import user_push

ENGINE_SRC = Path(__file__).resolve().parents[1] / "app" / "engine" / "scheduled_strategy_engine.py"


class TestCategoryNamesMatchTheTogglesOnThePhone:
    """보내는 쪽 이름과 고객이 켜고 끄는 이름이 **같은 한 벌**인가."""

    @pytest.mark.parametrize("category", [
        user_push.CATEGORY_EXECUTION,
        user_push.CATEGORY_SYSTEM,
        user_push.CATEGORY_SIGNAL,
        user_push.CATEGORY_TARGET,
        user_push.CATEGORY_STOP_LOSS,
    ])
    def test_보내는_이름이_토글에_있다(self, category):
        """`DEFAULT_PREFS` 에 없는 이름으로 보내면 `is_category_enabled` 가 늘 True 다 —
        고객이 끈 알림이 조용히 그대로 나간다."""
        assert category in DEFAULT_PREFS

    def test_다섯_토글이_모두_이름을_가졌다(self):
        """토글은 다섯인데 이름이 셋뿐이면 그 차이만큼 «빈 스위치» 다."""
        named = {
            user_push.CATEGORY_EXECUTION, user_push.CATEGORY_SYSTEM,
            user_push.CATEGORY_SIGNAL, user_push.CATEGORY_TARGET,
            user_push.CATEGORY_STOP_LOSS,
        }
        assert set(DEFAULT_PREFS) == named


class TestExitReasonPicksTheToggle:
    """청산 사유 → 고객이 실제로 끄고 켜는 토글."""

    def test_익절은_목표_도달_알림이다(self):
        assert user_push.exit_push_category("take_profit") == user_push.CATEGORY_TARGET

    def test_손절은_손절_알림이다(self):
        assert user_push.exit_push_category("stop_loss") == user_push.CATEGORY_STOP_LOSS

    def test_보유선_하드스탑도_손절이다(self):
        """`hold_line_stop` 은 «손절 로직을 대체» 하는 하드 스탑이다
        (`_check_exit_condition` 주석). 이름이 달라도 고객에게는 손절이다."""
        assert user_push.exit_push_category("hold_line_stop") == user_push.CATEGORY_STOP_LOSS

    @pytest.mark.parametrize("reason", ["trailing_stop", "close_time", "auto_hold_floor",
                                        "auto_hold_final", "", None, "처음 보는 사유"])
    def test_모르는_사유는_종전_그대로다(self, reason):
        """이름만 보고 옮기지 않는다(§178) — 종전 「체결 알림」 에서 한 글자도 안 움직인다."""
        assert user_push.exit_push_category(reason) == user_push.CATEGORY_EXECUTION


# ── 엔진이 그 표를 실제로 쓰는가 ────────────────────────────────────────────────

def _notify_calls():
    """엔진 소스의 `_notify(...)` 호출을 전부 모은다(문구 한 조각 + 키워드 이름)."""
    tree = ast.parse(ENGINE_SRC.read_text(encoding="utf-8"))
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        fn = node.func
        if not (isinstance(fn, ast.Name) and fn.id == "_notify"):
            continue
        text = " ".join(
            v.value for arg in node.args for v in ast.walk(arg)
            if isinstance(v, ast.Constant) and isinstance(v.value, str)
        )
        kwargs = {kw.arg: kw.value for kw in node.keywords}
        out.append((text, kwargs))
    return out


def _find(fragment):
    hits = [(t, k) for (t, k) in _notify_calls() if fragment in t]
    assert len(hits) == 1, f"'{fragment}' 를 적는 _notify 가 {len(hits)}개다(1개여야 한다)"
    return hits[0][1]


class TestEngineHandsTheCategoryOver:
    """표를 만들어 두고 안 부르면 고객 쪽은 한 글자도 안 바뀐다."""

    def test_전량_청산은_사유로_고른다(self):
        # ★이 글자는 `91c68361b` 가 「보유 기간: …주」 의 §178 거짓(라벨·단위 둘 다 틀림)을
        #   닫으며 「수량 …」 으로 바뀌었다 — 같은 _notify 를 가리키는 자리를 그 줄이 아니라
        #   한 벌뿐인 제목("예약 매도 체결 — ")으로 찾는다. 본문 글자가 또 바뀌어도
        #   깨지지 않도록 title 쪽 고정 문구를 쓴다.
        kwargs = _find("예약 매도 체결 — ")
        assert "category" in kwargs, "전량 청산 알림이 카테고리를 안 넘긴다"
        call = kwargs["category"]
        assert isinstance(call, ast.Call) and call.func.id == "exit_push_category"
        assert call.args[0].id == "exit_reason"

    def test_분할_매도도_사유로_고른다(self):
        kwargs = _find("🧩 분할 매도 ")
        assert "category" in kwargs, "분할 매도 알림이 카테고리를 안 넘긴다"
        call = kwargs["category"]
        assert isinstance(call, ast.Call) and call.func.id == "exit_push_category"
        assert call.args[0].id == "reason"

    def test_자동보유선_부분익절은_목표_도달이다(self):
        kwargs = _find("단계 익절 — ")
        assert "category" in kwargs, "부분익절 알림이 카테고리를 안 넘긴다"
        assert kwargs["category"].id == "CATEGORY_TARGET"

    def test_진입_체결은_종전_그대로_체결_알림이다(self):
        """매수는 익절도 손절도 아니다 — 기본값(`execution`)에서 움직이면 안 된다."""
        kwargs = _find("🎯 예약 매수 체결 — ")
        assert "category" not in kwargs
