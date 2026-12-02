"""알림함 — **나가지도 않은** 주문을 「매수 체결」로 적지 않는다(§178).

★고객이 겪던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
`_audit_to_notification` 은 실패를 `FAILED`·`ERROR` 접두로, 접수 불명을
`AMBIGUOUS_DISCONNECT` 접두로만 갈랐다. 그런데 예약매매 엔진에는 ★주문을 아예
보내지 않고 되돌아오는★ 문이 둘 더 있고 그 둘은 `BLOCKED_` 를 적는다 ::

  · `_license_blocks_buy` → `result="BLOCKED_LICENSE"` (`qty=0`·`price=0`)
  · `_limit_blocks_buy`   → `result=f"BLOCKED_LIMIT — {reason}"`

둘 다 `True` 를 돌려주면 호출부가 즉시 중단한다 — 증권사로 나간 주문이 **0건**이다.
그런데 접두가 세 갈래 어디에도 안 걸려 ★성공 갈래로 떨어졌다★ : 제목이
「매수 체결」이고 타입이 `execution` 이라 폰이 **초록 체결 아이콘**을 달았으며
(`alpha-mobile/app/notifications.tsx:58`·`:66`) 차단 사유는 **0글자**였다.
라이선스 갈래는 「0주 @ 0원」 이라는 없던 주문까지 적었다.

★바로 옆 `AMBIGUOUS_DISCONNECT` 는 2026-09-27 에 고쳐졌다★
(`test_notification_ambiguous_title.py`) — 그 시험이 **그 접두만** 재서 이 결함이
옆에서 살아남았다. 그래서 이 파일은 같은 꼴로 `BLOCKED_` 를 잰다.
"""
from pathlib import Path

from app.api.routes.notifications import _audit_to_notification, _blocked_reason

ENGINE = Path(__file__).resolve().parents[1] / "app" / "engine" / "scheduled_strategy_engine.py"


def _rec(result: str, **kw) -> dict:
    base = {
        "action": "BUY",
        "symbol": "005930",
        "qty": 10,
        "price": 70000.0,
        "result": result,
        "timestamp": "2026-10-02T01:00:00+00:00",
        "asset_class": "stock",
    }
    base.update(kw)
    return base


# ── 전제: 엔진이 정말 그 꼴로 적는가(이 시험의 근거가 낡지 않게) ──────────────

def test_engine_really_writes_blocked_records():
    """엔진이 꼴을 바꾸면 이 시험이 **먼저** 빨개진다."""
    src = ENGINE.read_text(encoding="utf-8")
    assert 'result="BLOCKED_LICENSE"' in src
    assert 'result=f"BLOCKED_LIMIT — {reason}"' in src


def test_engine_blocked_paths_send_no_order():
    """★«막혔다» 는 말이 정말 «주문 0건» 인가★ 두 문의 독스트링이 그렇게 적는다."""
    src = ENGINE.read_text(encoding="utf-8")
    # 두 함수 모두 True = 차단이고, 호출부는 즉시 중단한다.
    assert "True 면 **차단**(호출부는 즉시 중단해야 한다)." in src
    assert "True 면 **차단**(호출부는 즉시 중단)." in src
    # 그리고 부르는 자리는 모두 `if …blocks_buy(...): return` 꼴이다.
    assert src.count("_license_blocks_buy(strategy, broker") == 3
    assert src.count("_limit_blocks_buy(strategy, broker") == 3


# ── 제목: 「체결」이라고 적지 않는다 ─────────────────────────────────────────

def test_blocked_license_is_not_called_executed():
    n = _audit_to_notification(_rec("BLOCKED_LICENSE", qty=0, price=0))
    assert n["title"] == "매수 차단"
    assert "체결" not in n["title"]


def test_blocked_limit_is_not_called_executed():
    n = _audit_to_notification(
        _rec("BLOCKED_LIMIT — 종목당 주문 한도 초과 (1,200,000원 > 1,000,000원)"))
    assert n["title"] == "매수 차단"
    assert "체결" not in n["title"]


def test_blocked_is_not_called_failed_either():
    """★«실패» 도 아니다★ 실패는 주문이 나간 뒤 거부된 것이다."""
    for result in ("BLOCKED_LICENSE", "BLOCKED_LIMIT — 일일 매수 한도 초과 (…)"):
        assert "실패" not in _audit_to_notification(_rec(result))["title"]


# ── 타입: 폰이 초록 체결 아이콘을 달지 않는다 ────────────────────────────────

def test_blocked_type_is_not_execution():
    for result in ("BLOCKED_LICENSE", "BLOCKED_LIMIT — 종목당 주문 한도 초과 (…)"):
        n = _audit_to_notification(_rec(result))
        assert n["type"] != "execution"
        # 폰 표(`notifications.tsx`)가 아는 다섯 밖으로 나가면 아이콘이 빈다.
        assert n["type"] in ("execution", "target", "stop_loss", "system", "signal")


# ── 본문: 사유가 있고, «없던 체결 줄» 이 없다 ────────────────────────────────

def test_blocked_limit_body_carries_the_korean_reason():
    reason = "종목당 주문 한도 초과 (1,200,000원 > 1,000,000원)"
    n = _audit_to_notification(_rec(f"BLOCKED_LIMIT — {reason}"))
    assert reason in n["message"]
    assert "BLOCKED" not in n["message"]


def test_blocked_license_body_carries_a_reason():
    n = _audit_to_notification(_rec("BLOCKED_LICENSE", qty=0, price=0))
    assert "라이선스" in n["message"]
    assert "BLOCKED" not in n["message"]


def test_blocked_license_body_has_no_zero_fill_line():
    """★「0주 @ 0원」 은 없던 주문이다★ 라이선스 갈래는 `qty=0`·`price=0` 으로 적힌다."""
    n = _audit_to_notification(_rec("BLOCKED_LICENSE", qty=0, price=0))
    assert "0주" not in n["message"]
    assert "@" not in n["message"]


def test_blocked_limit_body_is_not_a_fill_line():
    """수량·금액은 «내려던» 값이라 체결 꼴(「10주 @ 70,000원」)로 적지 않는다."""
    n = _audit_to_notification(_rec("BLOCKED_LIMIT — 일일 매수 한도 초과 (오늘 0원)"))
    assert "10주 @" not in n["message"]


# ── 사유를 지어내지 않는다(§178) ─────────────────────────────────────────────

def test_unknown_blocked_token_invents_nothing():
    """표에도 없고 기록에도 한글이 없으면 **빈 문자열**이다 — 뜻을 짓지 않는다."""
    assert _blocked_reason("BLOCKED_SOMETHING_NEW") == ""
    n = _audit_to_notification(_rec("BLOCKED_SOMETHING_NEW"))
    assert n["title"] == "매수 차단"
    assert n["message"] == "005930"
    assert "BLOCKED" not in n["message"]


def test_blocked_reason_keeps_the_number_whole():
    """★60자로 끊으면 금액 숫자 가운데가 잘린다★ 그래서 문장 경계로 끊는다."""
    from app.middleware.order_validator import unknown_grade_note
    note = unknown_grade_note("weird_grade")
    core = "일일 매수 한도 초과 (오늘 1,234,567원 + 이번 500,000원 > 3,000,000원)"
    got = _blocked_reason(f"BLOCKED_LIMIT — {core}{note}")
    assert got == core          # 온전한 한 문장
    assert got.endswith(")")    # 숫자·괄호가 잘리지 않았다


# ── 안 바꾼 것: 종전 세 갈래는 한 글자도 안 움직였다 ─────────────────────────

def test_plain_success_still_says_executed():
    n = _audit_to_notification(_rec("SUCCESS"))
    assert n["title"] == "매수 체결"
    assert n["type"] == "execution"
    assert n["message"] == "005930 10주 @ 70,000원"


def test_failed_still_says_failed_with_reason():
    n = _audit_to_notification(_rec("FAILED"))
    assert n["title"] == "매수 실패"
    assert n["type"] == "stop_loss"
    assert "FAILED" in n["message"]


def test_ambiguous_still_says_unknown():
    n = _audit_to_notification(_rec("AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)"))
    assert n["title"] == "매수 접수 여부 불명"
    assert n["type"] == "stop_loss"
