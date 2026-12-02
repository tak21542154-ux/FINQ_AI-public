"""알림함 — **접수 여부를 모르는** 주문을 «체결» 로 적지 않는다(§178).

★고객이 겪던 것(2026-09-27 · 소스로 셌다 · 추측 0건)★
`_audit_to_notification` 은 실패를 `FAILED`·`ERROR` 접두로만 갈랐다. 그런데 엔진은
주문이 **나갔는지 아닌지 자체를 모르는** 회에 `AMBIGUOUS_DISCONNECT` 를 적고,
그 문장에도 청산 사유가 그대로 실려 있다 ::

  · `_execute_exit`        → `AMBIGUOUS_DISCONNECT reason=stop_loss — 접수 여부 불명(대사 대기)`
  · `_split_sell_tranche`  → `AMBIGUOUS_DISCONNECT split_sell 1/3 reason=take_profit — …`
  · 매수 셋 — 단발 · 물타기(`dca_tier=`) · 분할매수(`split_buy`)

접두가 `FAILED` 도 `ERROR` 도 아니므로 이 기록들은 **성공 갈래로 떨어졌다** —
손절이 접수됐는지도 모르는 회에 제목이 「손절 매도 체결」이었고, 익절 쪽은 타입까지
`target` 이라 폰이 **초록 «목표 달성» 아이콘**을 달았다. 매수 셋은 「매수 체결」이었다.
"""
from pathlib import Path

from app.api.routes.notifications import _audit_to_notification

ENGINE = Path(__file__).resolve().parents[1] / "app" / "engine" / "scheduled_strategy_engine.py"


def _rec(result: str, action: str = "SELL", **kw) -> dict:
    base = {
        "action": action,
        "symbol": "005930",
        "qty": 10,
        "price": 70000.0,
        "result": result,
        "timestamp": "2026-09-27T01:00:00+00:00",
        # ★국내주식 기록이라고 밝혀 적는다(조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ²)★ 「10주 @ 70,000원」
        #   은 **자산군을 아는 회**의 글자다. 안 밝히면 알림함은 단위·통화를
        #   생략한다(달러를 「원」으로 적지 않기 위해서다 — §178).
        "asset_class": "stock",
    }
    base.update(kw)
    return base


# ── 전제: 엔진이 정말 그 꼴로 적는가(이 시험의 근거가 낡지 않게) ──────────────

def test_engine_really_writes_ambiguous_disconnect_records():
    """엔진이 꼴을 바꾸면 이 시험이 **먼저** 빨개진다."""
    src = ENGINE.read_text(encoding="utf-8")
    # 매도 둘 — 사유가 실려 있다
    assert 'result=f"AMBIGUOUS_DISCONNECT reason={reason} — 접수 여부 불명(대사 대기)"' in src
    assert 'AMBIGUOUS_DISCONNECT split_sell {done + 1}/{count} reason={reason}' in src
    # 매수 셋
    assert 'result="AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)"' in src
    assert 'AMBIGUOUS_DISCONNECT dca_tier={tier + 1} — 접수 여부 불명(대사 대기)' in src
    assert 'AMBIGUOUS_DISCONNECT split_buy {tranche_no}/{count} — 접수 여부 불명(대사 대기)' in src


def test_ambiguous_prefix_is_neither_failed_nor_error():
    """종전 판정으로는 «성공» 이었다는 사실 자체를 못 박는다."""
    for r in ("AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)",
              "AMBIGUOUS_DISCONNECT reason=stop_loss — 접수 여부 불명(대사 대기)"):
        assert not r.startswith("FAILED")
        assert not r.startswith("ERROR")


# ── 매도 — 접수 여부 불명 ─────────────────────────────────────────────────────

def test_sell_ambiguous_stop_loss_is_not_called_filled():
    n = _audit_to_notification(_rec("AMBIGUOUS_DISCONNECT reason=stop_loss — 접수 여부 불명(대사 대기)"))
    assert n["title"] == "손절 매도 접수 여부 불명"
    assert "체결" not in n["title"]
    assert n["type"] == "stop_loss"


def test_sell_ambiguous_take_profit_gets_no_green_target_icon():
    n = _audit_to_notification(_rec("AMBIGUOUS_DISCONNECT reason=take_profit — 접수 여부 불명(대사 대기)"))
    assert n["title"] == "익절 매도 접수 여부 불명"
    assert n["type"] == "stop_loss"          # ★`target` 이면 폰이 초록 «목표 달성» 을 단다★
    assert n["type"] != "target"


def test_sell_ambiguous_split_sell_keeps_reason_label():
    n = _audit_to_notification(
        _rec("AMBIGUOUS_DISCONNECT split_sell 1/3 reason=take_profit — 접수 여부 불명(대사 대기)"))
    assert n["title"] == "익절 매도 접수 여부 불명"
    assert n["type"] == "stop_loss"


def test_sell_ambiguous_unknown_reason_gets_no_invented_korean():
    """표에 없는 사유는 이름을 안 붙인다 — 영문도 안 보인다(§178)."""
    n = _audit_to_notification(
        _rec("AMBIGUOUS_DISCONNECT reason=circuit_breaker — 접수 여부 불명(대사 대기)"))
    assert n["title"] == "매도 접수 여부 불명"
    assert "circuit_breaker" not in n["title"]


def test_sell_ambiguous_without_reason_still_says_unknown():
    n = _audit_to_notification(_rec("AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)"))
    assert n["title"] == "매도 접수 여부 불명"


# ── 매수 — 접수 여부 불명 ─────────────────────────────────────────────────────

def test_buy_ambiguous_is_not_called_filled():
    n = _audit_to_notification(_rec("AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)", action="BUY"))
    assert n["title"] == "매수 접수 여부 불명"
    assert n["type"] == "stop_loss"
    assert n["type"] != "execution"


def test_buy_ambiguous_dca_and_split_are_also_unknown():
    for r in ("AMBIGUOUS_DISCONNECT dca_tier=2 — 접수 여부 불명(대사 대기)",
              "AMBIGUOUS_DISCONNECT split_buy 1/3 — 접수 여부 불명(대사 대기)"):
        n = _audit_to_notification(_rec(r, action="BUY"))
        assert n["title"] == "매수 접수 여부 불명"
        assert n["type"] == "stop_loss"


# ── 본문 — 지어내지 않는다(§178) ─────────────────────────────────────────────

def test_ambiguous_body_invents_no_venue_guidance():
    """감사 기록에 `is_mock` 이 없다 — 「어디서 확인하라」를 단정하지 않는다."""
    for action in ("BUY", "SELL"):
        n = _audit_to_notification(
            _rec("AMBIGUOUS_DISCONNECT reason=stop_loss — 접수 여부 불명(대사 대기)", action=action))
        assert n["message"] == "005930 10주 @ 70,000원"
        for banned in ("증권사", "거래소", "모의투자", "대사", "AMBIGUOUS", "reason="):
            assert banned not in n["message"]


# ── 성공·실패 갈래는 한 글자도 안 바뀐다 ──────────────────────────────────────

def test_success_branches_unchanged():
    assert _audit_to_notification(
        _rec("SUCCESS reason=take_profit pnl=+12000 (+1.37%)"))["title"] == "목표수익 도달 — 매도 체결"
    assert _audit_to_notification(
        _rec("SUCCESS reason=stop_loss pnl=-4000 (-0.57%)"))["title"] == "손절 매도 체결"
    assert _audit_to_notification(_rec("SUCCESS half_sell pnl=+900"))["title"] == "매도 체결"
    assert _audit_to_notification(_rec("SUCCESS", action="BUY"))["title"] == "매수 체결"
    assert _audit_to_notification(_rec("SUCCESS", action="BUY"))["type"] == "execution"


def test_failed_branches_unchanged():
    n = _audit_to_notification(_rec("FAILED reason=stop_loss msg=주문가능금액을 초과했습니다"))
    assert n["title"] == "손절 매도 실패"
    assert n["message"].endswith("— 주문가능금액을 초과했습니다")
    assert _audit_to_notification(_rec("FAILED", action="BUY"))["title"] == "매수 실패"


def test_pnl_tail_still_added_to_successful_sell():
    n = _audit_to_notification(_rec("SUCCESS reason=take_profit pnl=+12000 (+1.37%)"))
    assert "손익 +12000 (+1.37%)" in n["message"]
