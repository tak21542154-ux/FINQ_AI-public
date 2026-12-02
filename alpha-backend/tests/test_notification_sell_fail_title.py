"""알림함 — **실패한 매도**를 «체결» 로 적지 않는다(§178).

★고객이 겪던 것(2026-09-27 · 소스로 셌다 · 추측 0건)★
`app/api/routes/notifications.py` 의 `_audit_to_notification` 은 SELL 갈래에서
사유를 **부분 일치**로 봤다(`"stop_loss" in result.lower()`). 그런데 엔진이 남기는
**실패** 기록에도 그 사유가 그대로 실려 있다 ::

  · `_execute_exit`        → `FAILED reason=stop_loss msg=<증권사 원문>`
  · `_split_sell_tranche`  → `FAILED split_sell 1/3 reason=take_profit`

그래서 손절이 **실패해 종목을 그대로 들고 있는 회**에 알림함 제목이
「손절 매도 체결」로, 익절이 실패한 회에 「목표수익 도달 — 매도 체결」로 떴다.
돈을 낸 고객이 **손실이 끊긴 줄로 읽는다.**

그리고 실패 사유도 버려졌다 — BUY 갈래는 `result` 를 본문에 붙이는데 SELL 갈래의
본문은 `f"{symbol} {qty}주 @ {price}원"` 한 줄이라 **왜 실패했는지가 0곳**이었다.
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

def test_engine_really_writes_reason_into_failed_sell_records():
    src = ENGINE.read_text(encoding="utf-8")
    assert 'result=f"FAILED reason={reason} msg={msg}"' in src
    assert 'result=f"FAILED split_sell {done + 1}/{count} reason={reason}"' in src


def test_exit_reasons_have_customer_words():
    """`_check_exit_condition` 이 내는 넷은 전부 한글 이름이 있다."""
    import app.engine.scheduled_strategy_engine as eng
    for reason in ("take_profit", "stop_loss", "trailing_stop", "hold_line_stop"):
        assert reason in eng._EXIT_REASON_LABELS, f"{reason} 가 제목에서 영문으로 나간다"


# ── 실패를 체결로 적지 않는다 ────────────────────────────────────────────────

def test_failed_stop_loss_sell_is_not_titled_as_filled():
    n = _audit_to_notification(_rec("FAILED reason=stop_loss msg=잔고가 부족합니다"))
    assert "체결" not in n["title"]
    assert n["title"] == "손절 매도 실패"
    assert n["type"] == "stop_loss"


def test_failed_take_profit_sell_is_not_titled_as_filled():
    n = _audit_to_notification(_rec("FAILED reason=take_profit msg=거부되었습니다"))
    assert "체결" not in n["title"]
    assert n["title"] == "익절 매도 실패"
    # ★`target` 이면 폰이 초록 «목표 달성» 아이콘을 단다 — 실패에 쓰면 안 된다.
    assert n["type"] == "stop_loss"


def test_failed_split_sell_is_not_titled_as_filled():
    n = _audit_to_notification(_rec("FAILED split_sell 1/3 reason=take_profit"))
    assert n["title"] == "익절 매도 실패"
    assert n["type"] == "stop_loss"


def test_failed_trailing_and_hold_line_get_their_own_words():
    assert _audit_to_notification(
        _rec("FAILED reason=trailing_stop msg=x")
    )["title"] == "트레일링 손절 매도 실패"
    assert _audit_to_notification(
        _rec("FAILED reason=hold_line_stop msg=x")
    )["title"] == "보유선 이탈 매도 실패"


def test_unknown_reason_shows_no_internal_token_in_title():
    """표에 없는 사유는 이름을 안 붙인다 — 영문도, 지어낸 한글도 안 보인다."""
    n = _audit_to_notification(_rec("FAILED reason=circuit_breaker msg=x"))
    assert n["title"] == "매도 실패"
    assert "circuit_breaker" not in n["title"]


def test_error_prefix_is_also_a_failure():
    n = _audit_to_notification(_rec("ERROR reason=stop_loss msg=타임아웃"))
    assert n["title"] == "손절 매도 실패"


# ── 왜 실패했는지를 본문에 적는다 ────────────────────────────────────────────

def test_broker_reason_reaches_the_customer():
    n = _audit_to_notification(
        _rec("FAILED reason=stop_loss msg=주문가능금액을 초과했습니다")
    )
    assert "주문가능금액을 초과했습니다" in n["message"]
    assert "005930 10주 @ 70,000원" in n["message"]


def test_no_reason_is_not_invented():
    """`msg=` 가 없는 기록(분할매도)에는 꼬리를 안 붙인다(§178)."""
    n = _audit_to_notification(_rec("FAILED split_sell 2/3 reason=stop_loss"))
    assert n["message"] == "005930 10주 @ 70,000원"


def test_internal_prefix_is_not_shown():
    n = _audit_to_notification(_rec("FAILED reason=stop_loss msg=거부"))
    assert "FAILED" not in n["message"]
    assert "reason=" not in n["message"]


# ── 성공 갈래는 «한 글자도» 안 바뀐다 ────────────────────────────────────────

def test_take_profit_success_unchanged():
    n = _audit_to_notification(_rec("SUCCESS reason=take_profit pnl=+12000 (+1.37%)"))
    assert n["title"] == "목표수익 도달 — 매도 체결"
    assert n["type"] == "target"
    assert "손익 +12000 (+1.37%)" in n["message"]


def test_stop_loss_success_unchanged():
    n = _audit_to_notification(_rec("SUCCESS reason=stop_loss pnl=-3000 (-0.4%)"))
    assert n["title"] == "손절 매도 체결"
    assert n["type"] == "stop_loss"


def test_plain_sell_success_unchanged():
    n = _audit_to_notification(_rec("SUCCESS"))
    assert n["title"] == "매도 체결"
    assert n["type"] == "execution"
    assert n["message"] == "005930 10주 @ 70,000원"


def test_buy_branch_unchanged():
    ok = _audit_to_notification(_rec("SUCCESS", action="BUY"))
    assert ok["title"] == "매수 체결"
    assert ok["type"] == "execution"
    bad = _audit_to_notification(_rec("FAILED", action="BUY"))
    assert bad["title"] == "매수 실패"
    assert bad["type"] == "stop_loss"


def test_system_branch_keeps_type_and_body():
    """BUY·SELL 밖의 갈래는 `type`·본문 꼴이 그대로다 — 제목만 한글이 됐다.

    ★종전에는 이 자리가 `assert n["title"] == "CANCEL"` 이었다(2026-10-02 에 고쳤다)★
      그 단정은 «그때 그랬다» 를 박아 둔 것이고, 그 글자가 바로 고객이 겪던 defect 다 —
      알림함 제목에 **영문 내부 이름**이 섰다. 같은 감사 기록이 흐르는 「📜 내 기록」은
      같은 줄을 진작부터 「주문 취소」라 불렀다(`audit_service._action_label`).
      한 사건을 두 화면이 다른 말로 부르던 것을 한 표로 묶었다.
    """
    n = _audit_to_notification(_rec("SUCCESS", action="CANCEL"))
    assert n["type"] == "system"
    assert n["title"] == "주문 취소"
    # 본문 꼴은 손대지 않았다 — 「{종목} — {result}」 그대로다.
    assert n["message"] == "005930 — SUCCESS"


def test_system_branch_unknown_action_stays_verbatim():
    """★표 밖의 값은 지어내지 않는다(§178)★ 이름표가 없는 유형은 원문 그대로다."""
    n = _audit_to_notification(_rec("SUCCESS", action="SOME_NEW_ACTION"))
    assert n["type"] == "system"
    assert n["title"] == "SOME_NEW_ACTION"


def test_futures_live_consent_title_is_korean():
    """실파일에 **27줄** 있는 `FUTURES_STRATEGY_LIVE_CONSENT` 가 한글 이름을 얻는다.

    `logs/audit/*.jsonl` 4,889줄 중 27줄이 이 action 이다(`result="CONSENT"` ·
    `qty=0`·`price=0`). 적는 자리는 `api/routes/futures_strategy.py:116` 하나다.
    말은 그 라우트가 이미 고객에게 쓰는 낱말이다(「실거래」·「사전동의」).
    """
    n = _audit_to_notification(
        _rec("CONSENT", action="FUTURES_STRATEGY_LIVE_CONSENT",
             symbol="BTC/USDT:USDT", qty=0, price=0.0)
    )
    assert n["type"] == "system"
    assert n["title"] == "선물 실거래 사전동의"
    # ★qty·price 가 0 이면 체결 줄로 적지 않는다★ 「0개 @ $0」 같은 글자를 만들지 않는다.
    # ★2026-10-02 — 이 줄이 박고 있던 글자가 defect 였다(조각 ᵈʳᵛ-ᵃᶜᵗⁿˡᵃᵇᵉˡ¹ ㈏)★
    #   제목만 한글로 고친 회차가 본문을 `result` 원문으로 두어 고객이
    #   「BTC/USDT:USDT — CONSENT」 를 읽었다. 사유 한 벌은 「📜 내 기록」과 공유한다
    #   (`audit_service._RESULT_TEXT`) — 경계는 `test_notification_consent_body.py` 가 잰다.
    assert n["message"] == (
        "BTC/USDT:USDT — 실거래(시뮬레이션 아님)에 동의한 기록입니다 — "
        "주문 체결 기록이 아닙니다."
    )
    assert "CONSENT" not in n["message"]
