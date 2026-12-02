"""test_gnuboard_ingest.py — 홈페이지→CRM 유입 알림 로직 단위 테스트

_notify_admin_signup:
  - 신규 User(created=True) 또는 event=='payment' 일 때만 관리자 알림 발송
  - 그 외(기존 User + signup/inquiry)엔 발송 안 함 → 중복 스팸 방지
send_telegram_alert 은 함수 내부에서 import 되므로 원본 모듈 심볼을 패치한다.
"""
import app.services.telegram_alert as tg
from app.api.routes.gnuboard_ingest import _notify_admin_signup, SignupIn


def _body(event="signup"):
    return SignupIn(mb_id="hong", email="hong@example.test", full_name="홍길동", event=event)


def test_notify_fires_on_new_signup(monkeypatch):
    sent = []
    monkeypatch.setattr(tg, "send_telegram_alert", lambda msg: sent.append(msg) or True)
    _notify_admin_signup(_body("signup"), user_id=42, created=True)
    assert len(sent) == 1
    assert "신규 가입" in sent[0]
    assert "hong" in sent[0]


def test_notify_skips_existing_user_signup(monkeypatch):
    sent = []
    monkeypatch.setattr(tg, "send_telegram_alert", lambda msg: sent.append(msg) or True)
    _notify_admin_signup(_body("signup"), user_id=42, created=False)
    assert sent == []  # 기존 User 재동기화 → 알림 없음


def test_notify_fires_on_payment_even_if_existing(monkeypatch):
    sent = []
    monkeypatch.setattr(tg, "send_telegram_alert", lambda msg: sent.append(msg) or True)
    _notify_admin_signup(_body("payment"), user_id=7, created=False)
    assert len(sent) == 1
    assert "결제" in sent[0]


def test_notify_swallows_send_errors(monkeypatch):
    def boom(msg):
        raise RuntimeError("telegram down")
    monkeypatch.setattr(tg, "send_telegram_alert", boom)
    # 예외가 유입 흐름으로 전파되면 안 됨
    _notify_admin_signup(_body("signup"), user_id=1, created=True)
