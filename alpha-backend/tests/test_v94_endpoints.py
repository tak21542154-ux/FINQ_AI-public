"""v9.4 신규 엔드포인트 스모크 테스트.

- KIS 검증 (status / test / test-order / 토큰 재발급)
- KIS WebSocket 관리 (start/stop/status/subscribe)
- 감사 로그 (my-orders / admin/orders / today)
- 알림 통합 (/api/notifications)
- 실시간 시세 (/api/live-prices)
- 푸시 카테고리 토글
- 시그널 정확도 (/api/ai/paper/accuracy)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
import main

client = TestClient(main.app)


# ─────────────────────────────────────────────────────────────────
# KIS 검증
# ─────────────────────────────────────────────────────────────────
def test_kis_status_auth_gate():
    assert client.get("/api/admin/brokers/kis/status").status_code in (401, 403)


def test_kis_test_auth_gate():
    assert client.post("/api/admin/brokers/kis/test").status_code in (401, 403)


def test_kis_test_order_auth_gate():
    assert client.post(
        "/api/admin/brokers/kis/test-order?code=005930&qty=1"
    ).status_code in (401, 403)


def test_kis_gate_status_public_no_auth():
    r = client.get("/api/brokers/kis/gate-status")
    assert r.status_code == 200
    body = r.json()
    assert "configured" in body
    assert "mode" in body


# ─────────────────────────────────────────────────────────────────
# KIS WebSocket 관리
# ─────────────────────────────────────────────────────────────────
def test_kis_ws_status_auth_gate():
    assert client.get("/api/admin/brokers/kis-ws/status").status_code in (401, 403)


def test_kis_ws_start_auth_gate():
    assert client.post("/api/admin/brokers/kis-ws/start").status_code in (401, 403)


def test_kis_ws_subscribe_auth_gate():
    assert client.post(
        "/api/admin/brokers/kis-ws/subscribe/005930"
    ).status_code in (401, 403)


def test_broker_sessions_admin_gate():
    assert client.get("/api/admin/brokers/sessions").status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# 감사 로그
# ─────────────────────────────────────────────────────────────────
def test_audit_my_orders_auth():
    assert client.get("/api/audit/my-orders").status_code in (401, 403)


def test_admin_audit_orders_auth():
    assert client.get("/api/admin/audit/orders").status_code in (401, 403)


def test_admin_audit_today_auth():
    assert client.get("/api/admin/audit/today").status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# 알림 통합
# ─────────────────────────────────────────────────────────────────
def test_notifications_auth():
    assert client.get("/api/notifications").status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# 실시간 시세
# ─────────────────────────────────────────────────────────────────
def test_live_prices_public_list():
    r = client.get("/api/live-prices")
    assert r.status_code == 200
    body = r.json()
    assert "count" in body
    assert "prices" in body


def test_live_prices_specific_404_unknown():
    r = client.get("/api/live-prices/nonexistent-symbol")
    assert r.status_code == 404


def test_live_prices_cache_update_visible():
    """update_price() 호출 → 캐시 + 엔드포인트로 가시화."""
    from app.services.live_price_cache import update_price, clear
    clear()
    update_price("TEST123", 100.5, 50, source="test")
    r = client.get("/api/live-prices/TEST123")
    assert r.status_code == 200
    body = r.json()
    assert body["symbol"] == "TEST123"
    assert body["price"] == 100.5
    assert body["source"] == "test"


# ─────────────────────────────────────────────────────────────────
# 푸시
# ─────────────────────────────────────────────────────────────────
def test_push_preferences_auth():
    assert client.get("/api/push/preferences").status_code in (401, 403)


def test_push_my_tokens_auth():
    assert client.get("/api/push/my-tokens").status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# 신호 정확도
# ─────────────────────────────────────────────────────────────────
def test_paper_accuracy_public():
    r = client.get("/api/ai/paper/accuracy?asset_class=kospi")
    assert r.status_code == 200
    body = r.json()
    # backtest_expectation_pct 키 존재 (값은 None 가능)
    assert "trades_count" in body
    assert "pairs_count" in body


def test_paper_accuracy_invalid_asset():
    r = client.get("/api/ai/paper/accuracy?asset_class=invalid")
    assert r.status_code == 422


# ─────────────────────────────────────────────────────────────────
# OpenAPI 태그 메타데이터
# ─────────────────────────────────────────────────────────────────
def test_openapi_has_v94_tags():
    r = client.get("/openapi.json")
    assert r.status_code == 200
    spec = r.json()
    tag_names = {t.get("name") for t in spec.get("tags", [])}
    # 핵심 v9 태그가 정의되어 있는지
    for required in ("AI 자동연구", "AI 모의투자", "거래소", "실시간 시세", "감사 로그", "알림"):
        assert required in tag_names, f"OpenAPI 태그 누락: {required}"
