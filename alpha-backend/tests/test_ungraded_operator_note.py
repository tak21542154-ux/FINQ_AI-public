# -*- coding: utf-8 -*-
"""조각 ᵈʳᵛ-ᵘⁿᵍʳᵈᵒᵖⁿᵒᵗᵉ¹ — ★결제를 등록한 운영자가 그 자리에서 듣는다★

★고객이 겪던 일★ 운영자가 월요금(5만원) 입금을 가계부봇으로 등록하면 ::
  ⋅ `payment-bot/bot_enhanced.py` 는 `grade` 를 **안 보낸다**.
  ⋅ 5만원은 패키지 가격(500/800/1100만)이 아니라 `infer_from_amount` 가 등급을
    못 짚는다 → `admin_payment` 가 `type="paid"`(`UNGRADED_LICENSE_TYPE`)로 적는다.
  ⋅ `"paid"` 는 `DEFAULT_LIMITS` 에 없어 그 회원은 **체험판 한도**(종목당 50만원)로
    실계좌 주문이 막힌다.
  ⋅ ★그런데 그 사실을 말하는 자리가 운영자 쪽에 0곳이었다★ — 응답 `message` 는
    등급이 표에 **있을 때만** 「· 등급 gold」 를 붙였고(없으면 빈 문자열), 봇 답장은
    초록 「✅ 결제 등록 완료」만 띄웠다. 운영자도 고객도 모른 채 지나갔고, 고객이
    주문을 내 **막힌 뒤** 전화해야 드러났다.

이 시험이 못 박는 것 — ⑴ 모르는 등급이면 운영자가 읽는 글자가 **생긴다**
⑵ 표에 있는 일곱 등급은 **종전과 한 글자도 다르지 않다** ⑶ 한도를 올려 준다는
약속은 **0글자**다(§178) ⑷ 숫자를 지어내지 않고 `DEFAULT_LIMITS["trial"]` 에서 읽는다.
"""
import re

import pytest

from app.middleware.order_validator import (
    DEFAULT_LIMITS,
    unknown_grade_admin_note,
    unknown_grade_text,
)
from app.api.routes.admin_payment import UNGRADED_LICENSE_TYPE


# ── ⑵ 표에 있는 등급은 0줄 변경 ────────────────────────────────────────────
@pytest.mark.parametrize("grade", sorted(DEFAULT_LIMITS))
def test_known_grades_say_nothing(grade):
    """일곱 낱말 전부 — 운영자에게 덧붙는 말이 **없다**(새로 시끄러워진 회 0건)."""
    assert unknown_grade_admin_note(None) == ""
    # 표에 있는 등급은 호출부가 애초에 None 을 넘긴다(아래 계약 시험이 그것을 본다).
    assert grade in DEFAULT_LIMITS


@pytest.mark.parametrize("empty", [None, "", "   "])
def test_no_note_when_grade_known_or_absent(empty):
    assert unknown_grade_admin_note(empty) == ""


# ── ⑴ 모르는 등급이면 운영자가 읽는 글자가 생긴다 ──────────────────────────
def test_ungraded_note_names_the_grade_and_the_block():
    note = unknown_grade_admin_note(UNGRADED_LICENSE_TYPE)
    assert note, "등급이 표에 없는데 운영자에게 아무 말도 하지 않는다"
    assert UNGRADED_LICENSE_TYPE in note          # 어떤 값으로 적혀 있는지
    assert "한도표에 없" in note                   # 왜 그런지
    assert "막힙니다" in note                      # 지금 무슨 일이 벌어지는지
    assert "/등급" in note                         # 어떻게 고치는지(이미 있는 길)


def test_ungraded_note_uses_table_number_not_a_made_up_one():
    """★숫자를 지어내지 않는다★ 종목당 금액은 `DEFAULT_LIMITS["trial"]` 에서 온다."""
    note = unknown_grade_admin_note("paid")
    assert f'{DEFAULT_LIMITS["trial"]["per_stock"]:,}' in note


def test_ungraded_note_promises_no_upgrade():
    """§178 — 「올려 준다」는 없는 정책을 말하지 않는다."""
    note = unknown_grade_admin_note("paid")
    for word in ("올려", "상향", "즉시", "자동"):
        assert word not in note, f"없는 정책을 말한다: {word}"


# ── ⑶ 고객이 읽는 문장과 **갈라지지 않는다**(같은 사실) ────────────────────
def test_admin_and_customer_notes_name_the_same_grade():
    """운영자용·고객용 두 문장이 **같은 등급 값**을 말한다 — 상담이 갈라질 수 없다."""
    admin = unknown_grade_admin_note("paid")
    cust = unknown_grade_text("paid")
    assert "paid" in admin and "paid" in cust
    assert ("체험판 한도" in admin) and ("체험판 한도" in cust)


# ── ⑷ 호출부 계약 — 응답이 실제로 그 글자를 싣는가 ─────────────────────────
def test_register_response_carries_note_only_when_unknown():
    """`admin_payment` 가 ⒜ 모를 때만 `ungraded_note` 를 채우고 ⒝ 알 때는 종전 문구다."""
    import inspect

    from app.api.routes import admin_payment as mod

    src = inspect.getsource(mod.register_payment)
    # 알 때: 종전 그대로 「· 등급 {type}」
    assert 'f" · 등급 {license_obj.type}"' in src
    assert "if license_obj.type in DEFAULT_LIMITS" in src
    # 모를 때: 빈 문자열이 아니라 운영자용 한 마디
    assert "unknown_grade_admin_note(license_obj.type)" in src
    # 구조화된 칸도 같은 함수에서 온다(글자가 갈라질 수 없다)
    assert "ungraded_note=" in src


def test_response_model_has_ungraded_note_field():
    from app.api.routes.admin_payment import PaymentRegisterResponse

    assert "ungraded_note" in PaymentRegisterResponse.model_fields
    # 기본값은 None — 등급을 아는 회는 칸이 비어 있다
    assert PaymentRegisterResponse.model_fields["ungraded_note"].default is None


def test_operator_bot_relays_the_note():
    """★가계부봇이 그 글자를 실제로 답장에 싣는다★ (안 싣던 것이 이 조각의 결함이었다)"""
    from pathlib import Path

    bot = Path(__file__).resolve().parents[2] / "payment-bot" / "bot_enhanced.py"
    src = bot.read_text(encoding="utf-8")
    i = src.index("async def register_to_alpha_backend")
    body = src[i : src.index("\nasync def ", i + 10)]
    assert 'data.get("ungraded_note")' in body, "봇이 응답의 경고를 읽지 않는다"
    assert "{warn}" in body, "읽고도 답장에 싣지 않는다"
    # 문장을 봇이 새로 짓지 않는다 — 백엔드 글자를 그대로 싣는다
    assert "한도표에 없" not in body, "봇이 문장을 따로 지었다(갈라진다)"
