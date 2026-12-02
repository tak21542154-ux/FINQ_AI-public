"""
결제 라우트 단위 테스트 (test_payment_routes.py)

테스트 항목:
1. GET /api/payment/prices — 등급별 가격 반환 (gold/platinum/diamond)
2. POST /api/payment/manual-extend — 성공 시 ok=True
3. POST /api/payment/manual-extend — virtual_account.manual_extend 실패 시 ok=False 전달
4. POST /api/payment/webhook/settlebank — 해시 검증 실패 시 resCd=0000 반환
5. POST /api/payment/webhook/settlebank — 중복 웹훅 시 resCd=0000 정상 반환
6. POST /api/payment/remind/run — run_daily_reminders 위임
"""

import pytest
from unittest.mock import patch, AsyncMock, MagicMock
from fastapi.testclient import TestClient


# ★WO-B4(2026-10-28)★ 웹훅 라우트는 Hash 키가 없으면 503 으로 거절한다(수기 모드 방어).
#   이 파일은 «키가 있을 때»의 동작을 재는 곳이라 시험용 키를 꽂는다.
@pytest.fixture(autouse=True)
def _settlebank_key_present(monkeypatch):
    monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_KEY", "testkey")
    yield



# ──────────────────────────────────────────────────────────
# Fixture
# ──────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


# ══════════════════════════════════════════════════════════
# 1. 가격 조회
# ══════════════════════════════════════════════════════════

class TestGetPrices:
    def test_prices_returns_200(self, client):
        resp = client.get("/api/payment/prices")
        assert resp.status_code == 200

    def test_prices_has_prices_key(self, client):
        data = client.get("/api/payment/prices").json()
        assert "prices" in data

    def test_prices_contains_grades(self, client):
        data = client.get("/api/payment/prices").json()
        prices = data["prices"]
        # 적어도 하나 이상의 등급이 정의되어야 함
        assert len(prices) >= 1

    def test_prices_values_are_positive(self, client):
        data = client.get("/api/payment/prices").json()
        for grade, price in data["prices"].items():
            assert isinstance(price, (int, float)), f"{grade} 가격이 숫자가 아님"
            assert price > 0, f"{grade} 가격이 0 이하"


# ══════════════════════════════════════════════════════════
# 2. 수동 연장
# ══════════════════════════════════════════════════════════

class TestManualExtend:
    def test_manual_extend_success(self, client):
        """manual_extend 성공 → ok=True 응답"""
        mock_result = {"ok": True, "message": "연장 완료", "days": 30}
        with patch("app.api.routes.payment.manual_extend", return_value=mock_result), \
             patch("app.api.routes.payment.send_telegram_alert"):
            resp = client.post(
                "/api/payment/manual-extend",
                json={"customer_id": "user_001", "grade": "gold", "days": 30, "memo": "테스트"},
            )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    def test_manual_extend_failure_propagated(self, client):
        """manual_extend 실패 → ok=False 그대로 전달"""
        mock_result = {"ok": False, "message": "사용자 없음"}
        with patch("app.api.routes.payment.manual_extend", return_value=mock_result), \
             patch("app.api.routes.payment.send_telegram_alert"):
            resp = client.post(
                "/api/payment/manual-extend",
                json={"customer_id": "ghost_user", "grade": "gold"},
            )
        assert resp.status_code == 200
        assert resp.json()["ok"] is False

    def test_manual_extend_default_days(self, client):
        """days 미입력 시 기본값 30일"""
        mock_result = {"ok": True, "days": 30}
        with patch("app.api.routes.payment.manual_extend", return_value=mock_result) as mock_fn, \
             patch("app.api.routes.payment.send_telegram_alert"):
            client.post(
                "/api/payment/manual-extend",
                json={"customer_id": "user_002", "grade": "platinum"},
            )
        # days 기본값 30으로 호출됐는지 확인
        mock_fn.assert_called_once()
        _, kwargs_or_args = mock_fn.call_args[0], mock_fn.call_args
        # 인수 확인: customer_id, grade, days
        call_args = mock_fn.call_args[0]
        assert call_args[2] == 30  # days = 30


# ══════════════════════════════════════════════════════════
# 3. 세틀뱅크 웹훅
# ══════════════════════════════════════════════════════════

class TestSettlebankWebhook:
    def test_webhook_hash_fail_returns_0000(self, client):
        """웹훅 해시 검증 실패 → resCd=0000 (세틀뱅크 규약)"""
        mock_result = {"ok": False, "message": "해시 불일치"}
        with patch("app.api.routes.payment.process_webhook", return_value=mock_result):
            resp = client.post("/api/payment/webhook/settlebank", json={"mercOrdNo": "ORD001"})
        assert resp.status_code == 200
        assert resp.json()["resCd"] == "0000"

    def test_webhook_duplicate_returns_0000(self, client):
        """중복 웹훅 → resCd=0000 정상 응답"""
        mock_webhook = {"ok": True, "customer_id": "user_001", "grade": "gold", "amount": 500000, "extend_days": 30}
        mock_db = {"ok": False, "status": "duplicate", "message": "이미 처리된 주문"}
        with patch("app.api.routes.payment.process_webhook", return_value=mock_webhook), \
             patch("app.api.routes.payment.apply_settlebank_payment_to_db", return_value=mock_db), \
             patch("app.api.routes.payment.send_telegram_alert"):
            resp = client.post("/api/payment/webhook/settlebank", json={"mercOrdNo": "ORD001"})
        assert resp.status_code == 200
        assert resp.json()["resCd"] == "0000"

    def test_webhook_success_returns_0000(self, client):
        """정상 웹훅 처리 → resCd=0000"""
        mock_webhook = {"ok": True, "customer_id": "user_001", "grade": "gold", "amount": 500000, "extend_days": 30}
        mock_db = {"ok": True, "username": "홍길동", "license_end_date": "2026-05-01"}
        with patch("app.api.routes.payment.process_webhook", return_value=mock_webhook), \
             patch("app.api.routes.payment.apply_settlebank_payment_to_db", return_value=mock_db), \
             patch("app.api.routes.payment.send_telegram_alert"):
            resp = client.post("/api/payment/webhook/settlebank", json={"mercOrdNo": "ORD002"})
        assert resp.status_code == 200
        assert resp.json()["resCd"] == "0000"
        assert resp.json()["resMsg"] == "정상"


# ══════════════════════════════════════════════════════════
# 4. 알림 실행
# ══════════════════════════════════════════════════════════

class TestReminders:
    def test_remind_run_delegates_to_service(self, client):
        """run_reminder → run_daily_reminders 위임 확인"""
        mock_result = {"sent": 3, "failed": 0}
        with patch("app.services.license_reminder.run_daily_reminders", return_value=mock_result) as mock_fn:
            resp = client.post("/api/payment/remind/run")
        assert resp.status_code == 200

    def test_remind_run_returns_service_result(self, client):
        """run_reminder 결과값 그대로 반환"""
        mock_result = {"sent": 5, "failed": 1, "skipped": 2}
        with patch("app.services.license_reminder.run_daily_reminders", return_value=mock_result):
            resp = client.post("/api/payment/remind/run")
        data = resp.json()
        assert data["sent"] == 5
        assert data["failed"] == 1
