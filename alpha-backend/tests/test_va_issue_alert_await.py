"""가상계좌 «발급 성공» 회가 500 을 돌려주지 않는가 (2026-09-30)

────────────────────────────────────────────────────────────────────────────
왜 필요한가
────────────────────────────────────────────────────────────────────────────
`send_telegram_alert` 는 **동기 함수**다 — `services/telegram_alert.py:35` 가
`def send_telegram_alert(message: str) -> bool` 다. 그런데 라우트
`POST /api/payment/virtual-account/issue` 한 곳에서만 `await` 를 붙여 부르고
있었다(저장소 전체에서 이 함수를 `await` 하던 유일한 자리다):

    await send_telegram_alert(...)   →  TypeError: object bool can't be
                                        used in 'await' expression

그 줄은 **발급이 성공했고 수기모드가 아닐 때만** 닿는다. 즉 ★실모드에서 발급이
성공한 회마다★ 라우트가 500 을 돌려줬다.

★고객이 잃는 것★ 그때 세틀뱅크 가상계좌는 **이미 진짜로 발급된 뒤**다 —
`issue_virtual_account` 가 세틀뱅크에 HTTP 를 먼저 보내고 돌아온 다음에 이 줄이
돈다. 그래서 고객은 「발급 실패」만 보고 **계좌번호를 못 받은 채** 3일짜리
가상계좌가 세틀뱅크에 남는다. 다시 누르면 계좌가 또 하나 발급된다.

★왜 여태 안 드러났나★ 두 가지가 겹쳤다.
 ⑴ 운영이 아직 **수기모드**(`SETTLEBANK_MID` 미설정)라 `mode == "manual"` 로
    빠져 이 줄에 안 닿는다.
 ⑵ 기존 시험이 **전부** `SETTLEBANK_MID` 를 `""` 로 패치한다
    (`test_virtual_account.py:89·97·105·112`) — 즉 시험도 수기 갈래만 밟았다.
그래서 10월 판매재개로 `SETTLEBANK_MID` 를 켜는 순간 처음 터질 자리였다.

이 파일은 ★실모드 갈래★ 를 밟는 첫 시험이다.
"""
import asyncio
import logging

import pytest

from app.api.routes import payment as payment_routes


REAL_MODE_RESULT = {
    "ok": True,
    "mode": "settlebank",
    "bank_name": "국민은행",
    "account_no": "12345678901234",
    "amount": 990000,
    "expire_date": "20261003",
    "order_no": "ALPHA42_20260930120000",
}


def _call(monkeypatch, *, result=None, alert=None):
    """라우트를 실제로 돌려 «돌려준 값» 을 받는다. 예외가 나면 그대로 터진다."""
    sent = []

    async def _fake_issue(customer_id, customer_name, grade):
        return dict(result if result is not None else REAL_MODE_RESULT)

    def _fake_alert(message):
        sent.append(message)
        if alert is not None:
            return alert(message)
        return True

    monkeypatch.setattr(payment_routes, "issue_virtual_account", _fake_issue)
    monkeypatch.setattr(payment_routes, "send_telegram_alert", _fake_alert)

    # 2026-11-15 보안감사 — 라우트가 인증 사용자에서 신원을 얻는다(본문 무시).
    class _User:
        id = 42
        full_name = "홍길동"
        username = "hong"

    req = payment_routes.IssueRequest(grade="gold")
    return asyncio.run(payment_routes.issue_va(req, _User())), sent


# ═══════════════════════════════════════════════════════════════════════════
# ★이 회차가 고친 것★ 실모드 발급 성공이 터지지 않는다
# ═══════════════════════════════════════════════════════════════════════════

def test_real_mode_success_does_not_raise(monkeypatch):
    """★되돌리면 이 하나가 먼저 빨강이 된다★

    `await send_telegram_alert(...)` 로 되돌리면 여기서
    `TypeError: object bool can't be used in 'await' expression` 이 난다.
    """
    out, _ = _call(monkeypatch)
    assert out["ok"] is True


def test_real_mode_returns_the_account_number_to_the_customer(monkeypatch):
    """★고객이 실제로 잃던 것★ 계좌번호·은행·금액·기한이 그대로 돌아온다."""
    out, _ = _call(monkeypatch)
    assert out["account_no"] == "12345678901234"
    assert out["bank_name"] == "국민은행"
    assert out["amount"] == 990000
    assert out["expire_date"] == "20261003"


def test_nothing_goes_wrong_when_the_alert_succeeds(monkeypatch, caplog):
    """★`await` 를 되돌리면 이 하나가 빨강이 된다★

    아래 `try/except` 가 `TypeError` 까지 삼키므로 «터지는가» 로는 못 가른다 —
    그래서 ★알림이 멀쩡한 회에 오류 기록이 0건인가★ 로 잰다. `await` 가 붙어
    있으면 `object bool can't be used in 'await' expression` 이 잡혀 여기에
    기록이 남는다(고객에게 알림도 안 간다).
    """
    with caplog.at_level(logging.ERROR):
        out, sent = _call(monkeypatch)

    assert out["ok"] is True
    assert len(sent) == 1
    fails = [r.getMessage() for r in caplog.records if "발급 알림 발송 실패" in r.getMessage()]
    assert fails == []


def test_alert_is_sent_once_with_the_account_in_it(monkeypatch):
    """알림은 그대로 나간다 — 고치면서 알림을 잃지 않았는지 못 박는다."""
    _, sent = _call(monkeypatch)
    assert len(sent) == 1
    body = sent[0]
    assert "가상계좌 발급" in body
    assert "홍길동" in body
    assert "12345678901234" in body
    # 금액은 천단위 구분이 붙는다(`{:,}`) — 종전 문구 그대로다.
    assert "990,000원" in body


# ═══════════════════════════════════════════════════════════════════════════
# ★알림이 넘어져도 계좌번호는 간다★ 이 파일(`_alert_unclaimed_payment`)의 규율
# ═══════════════════════════════════════════════════════════════════════════

def test_account_survives_an_alert_that_raises(monkeypatch, caplog):
    """지금 구현은 안에서 예외를 삼키지만, 그게 바뀌어도 계좌를 잃으면 안 된다."""
    def _boom(_message):
        raise RuntimeError("telegram down")

    with caplog.at_level(logging.ERROR):
        out, sent = _call(monkeypatch, alert=_boom)

    assert out["account_no"] == "12345678901234"   # 고객은 계좌를 받는다
    assert len(sent) == 1                          # 부르기는 했다
    # 사람이 볼 수 있게 남긴다 — 조용히 삼키지 않는다(§178).
    assert any("발급 알림 발송 실패" in r.getMessage() for r in caplog.records)


# ═══════════════════════════════════════════════════════════════════════════
# 안 바뀐 것 — 종전 갈래 둘
# ═══════════════════════════════════════════════════════════════════════════

def test_manual_mode_still_sends_no_alert(monkeypatch):
    """수기모드는 종전대로 알림이 0건이다(고객에게 줄 계좌가 없다)."""
    manual = {"ok": True, "mode": "manual", "amount": 990000}
    out, sent = _call(monkeypatch, result=manual)
    assert out == manual
    assert sent == []


def test_failed_issue_sends_no_alert(monkeypatch):
    """발급 실패는 종전대로 알림이 0건이고 사유가 그대로 돌아간다."""
    bad = {"ok": False, "status": "unknown_grade", "error": "알 수 없는 등급입니다: starter"}
    out, sent = _call(monkeypatch, result=bad)
    assert out == bad
    assert sent == []
