"""입금 웹훅 봉인 — 키 없으면 503, 상점 ID 다르면 거절 (WO-B4, 2026-10-28).

★왜★ `generate_hash = sha256(data + KEY)` 라 KEY 가 비면 누구나 정상 해시를 만든다.
운영은 수기 모드(키 미설정)인데 공개 웹훅은 열려 있었다 — 주문번호 형식과 요금표
금액만 맞추면 가짜 입금으로 라이선스가 연장될 수 있었다.
"""
import hashlib
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.services import virtual_account as va
from main import app

client = TestClient(app)


def _payload(merc_id="MID", order_no="ALPHA1012026032410000", amt="5000000", res_cd="0000"):
    h = hashlib.sha256((merc_id + order_no + amt + res_cd + (va.SETTLEBANK_KEY or "")).encode()).hexdigest()
    return {"mercId": merc_id, "mercOrdNo": order_no, "amt": amt, "resCd": res_cd, "hashCd": h}


def test_webhook_is_503_without_hash_key_permission(monkeypatch):
    monkeypatch.setattr(va, "SETTLEBANK_KEY", "")
    with patch("app.api.routes.payment.apply_settlebank_payment_to_db") as apply_db, \
         patch("app.api.routes.payment.send_telegram_alert"):
        r = client.post("/api/payment/webhook/settlebank", json=_payload())
    assert r.status_code == 503, r.text
    assert "수기" in r.json()["detail"]
    apply_db.assert_not_called()


def test_webhook_accepts_with_key_permission(monkeypatch):
    monkeypatch.setattr(va, "SETTLEBANK_KEY", "testkey")
    monkeypatch.setattr(va, "SETTLEBANK_MID", "")
    ok = {"ok": True, "customer_id": "101", "grade": "gold", "amount": 5000000, "extend_days": 30}
    with patch("app.api.routes.payment.process_webhook", return_value=ok), \
         patch("app.api.routes.payment.apply_settlebank_payment_to_db",
               return_value={"ok": True, "status": "done"}), \
         patch("app.api.routes.payment.send_telegram_alert"):
        r = client.post("/api/payment/webhook/settlebank", json=_payload())
    assert r.status_code == 200
    assert r.json()["resCd"] == "0000"


def test_process_webhook_rejects_other_merchant_when_mid_set(monkeypatch):
    monkeypatch.setattr(va, "SETTLEBANK_KEY", "testkey")
    monkeypatch.setattr(va, "SETTLEBANK_MID", "OURMID")
    out = va.process_webhook(_payload(merc_id="SOMEONE"))
    assert out["ok"] is False
    assert out["reason"] == "merc_id_mismatch"
    good = va.process_webhook(_payload(merc_id="OURMID"))
    assert good["ok"] is True and good["grade"] == "gold"


def test_process_webhook_skips_mid_check_in_manual_mode(monkeypatch):
    """MID 미설정(수기 모드)이면 대조할 값이 없다 — 라우트가 키 부재로 막는 것이 방어선."""
    monkeypatch.setattr(va, "SETTLEBANK_KEY", "testkey")
    monkeypatch.setattr(va, "SETTLEBANK_MID", "")
    assert va.process_webhook(_payload(merc_id="ANY"))["ok"] is True


def test_enabled_flag_tracks_key(monkeypatch):
    monkeypatch.setattr(va, "SETTLEBANK_KEY", "")
    assert va.settlebank_webhook_enabled() is False
    monkeypatch.setattr(va, "SETTLEBANK_KEY", "k")
    assert va.settlebank_webhook_enabled() is True
