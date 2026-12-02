"""v9 신규 엔드포인트 스모크 테스트 (2026-05-12)

- /api/health (인증 불필요)
- /api/strategies/scheduled/consent-text (인증 불필요)
- /api/instances (인증 필요 — 401 만 검증)
- /api/admin/instances/all (어드민 필요)
- /api/sniper/* (인증 + 인스턴스 소유)
"""
from fastapi.testclient import TestClient
import main


client = TestClient(main.app)


def test_health_ok():
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "timestamp" in body


def test_health_detailed_keys():
    r = client.get("/api/health/detailed")
    assert r.status_code == 200
    keys = set(r.json().keys())
    # 핵심 키 존재
    assert "overall" in keys
    assert "database" in keys


def test_health_detailed_requires_admin_auth():
    """무인증 호출은 거부된다(Q-189) — 브로커·DB·WS·주문큐 상태 무단 노출 방지."""
    r = client.get("/api/health/detailed")
    assert r.status_code in (401, 403), r.text


def test_scheduled_consent_text_public():
    """동의 문구는 인증 불필요 (등록 폼이 가입 전 사용자도 미리 봄)."""
    r = client.get("/api/strategies/scheduled/consent-text")
    assert r.status_code == 200
    body = r.json()
    assert "text" in body
    assert "자본시장법" in body["text"] or "시스템트레이딩" in body["text"]


def test_instances_requires_auth():
    """인증 없으면 401."""
    r = client.get("/api/instances")
    assert r.status_code in (401, 403)


def test_admin_instances_requires_admin():
    """어드민 권한 없으면 401/403."""
    r = client.get("/api/admin/instances/all")
    assert r.status_code in (401, 403)


def test_sniper_active_requires_admin():
    r = client.get("/api/sniper/active")
    assert r.status_code in (401, 403)


def test_admin_scheduled_list_requires_admin():
    """관리자 예약 매매 목록 — 인증/권한 없으면 401/403."""
    r = client.get("/api/admin/strategies/scheduled")
    assert r.status_code in (401, 403)


def test_admin_scheduled_summary_requires_admin():
    r = client.get("/api/admin/strategies/scheduled/summary")
    assert r.status_code in (401, 403)


def test_admin_scheduled_force_cancel_requires_admin():
    r = client.post("/api/admin/strategies/scheduled/1/force-cancel")
    assert r.status_code in (401, 403, 405)
