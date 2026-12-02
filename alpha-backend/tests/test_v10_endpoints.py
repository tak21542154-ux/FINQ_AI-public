"""v10 관리자 고도화 — 감사/행동/리스크/리포트 엔드포인트 가드 테스트 (2026-05-13).

인증 토큰이 없으면 401/403 — 권한 누락 회귀 방지.
"""
from fastapi.testclient import TestClient

import main


client = TestClient(main.app)


def test_admin_audit_requires_admin():
    r = client.get("/api/admin/audit/actions")
    assert r.status_code in (401, 403)


def test_activity_by_event_requires_admin():
    r = client.get("/api/admin/activity/by-event")
    assert r.status_code in (401, 403)


def test_activity_by_day_requires_admin():
    r = client.get("/api/admin/activity/by-day")
    assert r.status_code in (401, 403)


def test_activity_top_users_requires_admin():
    r = client.get("/api/admin/activity/top-users")
    assert r.status_code in (401, 403)


def test_activity_churn_requires_admin():
    r = client.get("/api/admin/activity/churn/1")
    assert r.status_code in (401, 403)


def test_risk_snapshot_requires_admin():
    r = client.get("/api/admin/risk/snapshot/1")
    assert r.status_code in (401, 403)


def test_risk_alerts_requires_admin():
    r = client.get("/api/admin/risk/alerts")
    assert r.status_code in (401, 403)


def test_risk_scan_requires_admin():
    r = client.post("/api/admin/risk/scan")
    assert r.status_code in (401, 403)


def test_run_daily_digest_requires_admin():
    r = client.post("/api/admin/reports/run-daily")
    assert r.status_code in (401, 403)
