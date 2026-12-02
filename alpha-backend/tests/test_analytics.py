"""트래픽·유입경로 분석 API 테스트 (2026-07).

대상:
  - app/api/routes/analytics.py (POST /api/track, /api/admin/analytics/*)
  - app/models/analytics.py (AnalyticsEvent)
  - CORS 오리진(app/core/config.py, app/middleware/security.py)

실 DB(인메모리 SQLite, StaticPool — test_crm_admin.py 패턴)로 수집·집계 실동작 검증.
비콘(/api/track)은 공개(인증 없음), 집계는 get_current_admin 게이트.

주의: conftest.override_auth 는 테스트명에 'requires_admin' 등 힌트가 있으면 인증
자동주입을 건너뛴다 → 비관리자 403 검증 테스트는 반드시 힌트가 포함된 이름을 쓴다.
"""
import hashlib

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_admin, get_current_user
from app.models.analytics import AnalyticsEvent
from app.api.routes.analytics import (
    public_router, admin_router,
    hash_ip, parse_referrer_host, parse_device_type, _IP_SALT,
)


# ── DB fixtures ────────────────────────────────────────────────────────────────
@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def SessionLocal(db_engine):
    return sessionmaker(bind=db_engine)


def _admin():
    class _U:
        id, is_admin, is_active, username = 999, True, True, "admin"
    return _U()


def _build_app(SessionLocal, admin=_admin()):
    app = FastAPI()
    app.include_router(public_router)
    app.include_router(admin_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    if admin is not None:
        app.dependency_overrides[get_current_admin] = lambda: admin
    return app


@pytest.fixture
def client(SessionLocal):
    app = _build_app(SessionLocal)
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _seed(SessionLocal, **kw):
    s = SessionLocal()
    try:
        ev = AnalyticsEvent(**kw)
        s.add(ev)
        s.commit()
        s.refresh(ev)
        return ev.id
    finally:
        s.close()


# ══════════════════════════════════════════════════════════════════════════════
# 1) 수집(비콘)
# ══════════════════════════════════════════════════════════════════════════════
def test_track_collects_and_returns_ok(client, SessionLocal):
    r = client.post("/api/track", json={
        "event": "pageview", "path": "/pricing",
        "referrer": "https://www.google.com/search?q=alpha",
        "utm_source": "google", "utm_medium": "cpc", "utm_campaign": "spring",
        "session_id": "sess-1",
    })
    assert r.status_code == 200
    assert r.json() == {"ok": True}

    s = SessionLocal()
    try:
        rows = s.query(AnalyticsEvent).all()
        assert len(rows) == 1
        ev = rows[0]
        assert ev.event == "pageview"
        assert ev.path == "/pricing"
        assert ev.referrer_host == "google.com"   # www 제거 + host 파싱
        assert ev.utm_source == "google" and ev.utm_medium == "cpc"
        assert ev.session_id == "sess-1"
    finally:
        s.close()


def test_track_always_200_on_bad_body(client):
    # 깨진/비-JSON 본문 (sendBeacon text/plain 등) 이어도 사이트를 깨지 않는다.
    r = client.post("/api/track", data="not-json-at-all",
                    headers={"Content-Type": "text/plain"})
    assert r.status_code == 200 and r.json() == {"ok": True}
    # 알 수 없는 event 는 'custom' 으로 정규화
    r2 = client.post("/api/track", json={"event": "weird_event", "path": "/x", "session_id": "s"})
    assert r2.status_code == 200


def test_track_stores_ip_hash_not_raw_ip(client, SessionLocal):
    r = client.post("/api/track", json={"event": "pageview", "path": "/", "session_id": "s"})
    assert r.status_code == 200
    s = SessionLocal()
    try:
        ev = s.query(AnalyticsEvent).first()
        assert ev.ip_hash is not None and len(ev.ip_hash) == 64  # sha256 hex
        # TestClient peer host 는 'testclient' → 원문이 그대로 저장되지 않았음을 확인
        assert ev.ip_hash != "testclient"
        assert ev.ip_hash == hashlib.sha256(("testclient" + _IP_SALT).encode()).hexdigest()
    finally:
        s.close()


@pytest.mark.parametrize("ua,expected", [
    ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148", "mobile"),
    ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko Firefox/120.0", "desktop"),
    ("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", "tablet"),
    ("Googlebot/2.1 (+http://www.google.com/bot.html)", "bot"),
])
def test_track_parses_device_type(client, SessionLocal, ua, expected):
    client.post("/api/track", json={"event": "pageview", "path": "/", "session_id": "s"},
                headers={"User-Agent": ua})
    s = SessionLocal()
    try:
        ev = s.query(AnalyticsEvent).order_by(AnalyticsEvent.id.desc()).first()
        assert ev.device_type == expected
    finally:
        s.close()


def test_parse_helpers_units():
    assert parse_referrer_host("https://www.Naver.com/x?y=1") == "naver.com"
    assert parse_referrer_host("naver.com/path") == "naver.com"
    assert parse_referrer_host(None) is None
    assert parse_device_type(None) == "unknown"
    assert hash_ip(None) is None
    assert hash_ip("1.2.3.4") != "1.2.3.4"


# ══════════════════════════════════════════════════════════════════════════════
# 2) 집계(어드민)
# ══════════════════════════════════════════════════════════════════════════════
def test_traffic_aggregation(client, SessionLocal):
    for sid in ("a", "a", "b"):   # session a(2 pv), session b(1 pv)
        _seed(SessionLocal, event="pageview", path="/", session_id=sid, ip_hash=hash_ip(sid))
    r = client.get("/api/admin/analytics/traffic?days=30")
    assert r.status_code == 200
    body = r.json()
    assert body["totals"]["pageviews"] == 3
    assert body["totals"]["sessions"] == 2
    assert body["totals"]["visitors"] == 2
    assert len(body["series"]) >= 1


def test_sources_channel_classification(client, SessionLocal):
    # direct: referrer/utm 없음
    _seed(SessionLocal, event="pageview", path="/", session_id="d1")
    # paid: utm_medium=cpc
    _seed(SessionLocal, event="pageview", path="/", session_id="p1",
          utm_source="google", utm_medium="cpc", referrer_host="google.com")
    # organic(검색엔진 referrer, utm 없음)
    _seed(SessionLocal, event="pageview", path="/", session_id="o1", referrer_host="google.com")
    # organic(utm_medium=organic)
    _seed(SessionLocal, event="pageview", path="/", session_id="o2", utm_medium="organic")
    # referral(비검색 referrer, utm 없음)
    _seed(SessionLocal, event="pageview", path="/", session_id="r1", referrer_host="github.com")

    r = client.get("/api/admin/analytics/sources?days=30")
    assert r.status_code == 200
    ch = r.json()["channel"]
    assert ch["direct"] == 1
    assert ch["paid"] == 1
    assert ch["organic"] == 2
    assert ch["referral"] == 1
    # referrers/utm 차원도 정직 집계
    hosts = {row["host"] for row in r.json()["referrers"]}
    assert "github.com" in hosts


def test_pages_and_devices(client, SessionLocal):
    _seed(SessionLocal, event="pageview", path="/pricing", session_id="s1", device_type="mobile")
    _seed(SessionLocal, event="pageview", path="/pricing", session_id="s2", device_type="desktop")
    _seed(SessionLocal, event="pageview", path="/faq", session_id="s3", device_type="mobile")
    pages = client.get("/api/admin/analytics/pages?days=30&limit=10").json()
    assert pages[0]["path"] == "/pricing" and pages[0]["pageviews"] == 2
    devices = client.get("/api/admin/analytics/devices?days=30").json()["device_type"]
    dmap = {d["value"]: d["sessions"] for d in devices}
    assert dmap.get("mobile") == 2 and dmap.get("desktop") == 1


def test_attribution(client, SessionLocal):
    _seed(SessionLocal, event="signup_start", path="/s", user_id=1, utm_source="google", utm_medium="cpc")
    _seed(SessionLocal, event="signup_start", path="/s", user_id=2, utm_source="google", utm_medium="cpc")
    _seed(SessionLocal, event="signup_start", path="/s", user_id=3)   # 출처 없음 → direct
    rows = client.get("/api/admin/analytics/attribution?days=30").json()
    by_source = {r["source"]: r["signups"] for r in rows}
    assert by_source.get("google") == 2
    assert by_source.get("direct") == 1


def test_overview(client, SessionLocal):
    _seed(SessionLocal, event="pageview", path="/", session_id="s1", ip_hash=hash_ip("s1"))
    _seed(SessionLocal, event="pageview", path="/", session_id="s2", ip_hash=hash_ip("s2"))
    _seed(SessionLocal, event="signup_start", path="/s", user_id=1, session_id="s1")
    ov = client.get("/api/admin/analytics/overview?days=30").json()
    assert ov["pageviews"] == 2
    assert ov["sessions"] == 2
    assert ov["signups"] == 1
    assert ov["conversion_rate"] == pytest.approx(0.5)


def test_empty_windows_return_zero_not_fake(client):
    # 데이터 없으면 0/빈배열 정직 반환(§178).
    assert client.get("/api/admin/analytics/traffic?days=7").json()["totals"]["pageviews"] == 0
    assert client.get("/api/admin/analytics/pages?days=7").json() == []
    assert client.get("/api/admin/analytics/attribution?days=7").json() == []
    ov = client.get("/api/admin/analytics/overview?days=7").json()
    assert ov["pageviews"] == 0 and ov["signups"] == 0 and ov["conversion_rate"] == 0.0


# ══════════════════════════════════════════════════════════════════════════════
# 3) 권한 게이트 & CORS
# ══════════════════════════════════════════════════════════════════════════════
def test_admin_analytics_requires_admin_403(SessionLocal):
    """비관리자(인증된 일반 유저)의 집계 접근은 403 (get_current_admin 게이트).

    이름에 'requires_admin' 힌트 → conftest 자동 관리자주입 skip.
    """
    app = _build_app(SessionLocal, admin=None)   # get_current_admin 오버라이드 안 함(실제 게이트)

    class _NonAdmin:
        id, is_admin, is_active, username = 5, False, True, "user"

    app.dependency_overrides[get_current_user] = lambda: _NonAdmin()
    with TestClient(app, raise_server_exceptions=False) as c:
        for path in ("/traffic", "/sources", "/pages", "/devices", "/attribution", "/overview"):
            r = c.get(f"/api/admin/analytics{path}")
            assert r.status_code == 403, f"{path} → {r.status_code}"
    app.dependency_overrides.clear()


def test_cors_allows_homepage_origin(SessionLocal):
    """홈페이지(alphakai.cafe24.com) cross-origin /api/track 이 CORS 로 허용된다."""
    from app.core.config import settings
    assert "https://alphakai.cafe24.com" in settings.CORS_ORIGINS
    # SecurityMiddleware 화이트리스트에도 포함(비콘 Origin 차단 회피)
    from app.middleware.security import ALLOWED_ORIGINS
    assert "https://alphakai.cafe24.com" in ALLOWED_ORIGINS

    app = FastAPI()
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
    )
    app.include_router(public_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    c = TestClient(app)
    origin = "https://alphakai.cafe24.com"
    r = c.post("/api/track", json={"event": "pageview", "path": "/", "session_id": "s"},
               headers={"Origin": origin})
    assert r.status_code == 200
    assert r.headers.get("access-control-allow-origin") == origin
    app.dependency_overrides.clear()


# ══════════════════════════════════════════════════════════════════════════════
# K01/K03 — 유입경로별 유료전환 귀속 (2026-07 4차)
# ══════════════════════════════════════════════════════════════════════════════
def _seed_payment(SessionLocal, user_id: int, amount: int, status: str = "done", oid: str = None):
    from app.models.payment import Payment
    s = SessionLocal()
    try:
        p = Payment(
            user_id=user_id,
            order_id=oid or f"ord-{user_id}-{status}-{amount}",
            order_name="테스트 플랜",
            amount=amount,
            status=status,
            plan_type="pro",
        )
        s.add(p)
        s.commit()
    finally:
        s.close()


def test_attribution_paid_conversion(client, SessionLocal):
    """유입경로별 signups 뿐 아니라 실제 결제(paid/revenue/paid_rate)까지 귀속."""
    _seed(SessionLocal, event="signup_start", path="/s", user_id=1, utm_source="google", utm_medium="cpc")
    _seed(SessionLocal, event="signup_start", path="/s", user_id=2, utm_source="google", utm_medium="cpc")
    _seed(SessionLocal, event="signup_start", path="/s", user_id=3, utm_source="naver", utm_medium="cpc")

    _seed_payment(SessionLocal, user_id=1, amount=99000)              # google → 결제
    _seed_payment(SessionLocal, user_id=3, amount=50000, status="failed")  # naver → 실패(집계 제외)

    rows = client.get("/api/admin/analytics/attribution?days=30").json()
    by_source = {r["source"]: r for r in rows}

    g = by_source["google"]
    assert g["signups"] == 2
    assert g["paid"] == 1
    assert g["revenue"] == 99000
    assert g["paid_rate"] == pytest.approx(0.5)

    n = by_source["naver"]
    assert n["signups"] == 1
    # 실패 결제는 매출/전환에 포함하지 않는다(§178 — 가짜 성과 금지).
    assert n["paid"] == 0 and n["revenue"] == 0 and n["paid_rate"] == 0.0


def test_attribution_multiple_payments_sum_once(client, SessionLocal):
    """한 회원이 여러 번 결제해도 paid 는 1명, revenue 는 합산."""
    _seed(SessionLocal, event="signup_start", path="/s", user_id=1, utm_source="kakao")
    _seed_payment(SessionLocal, user_id=1, amount=30000, oid="ord-a")
    _seed_payment(SessionLocal, user_id=1, amount=20000, oid="ord-b")

    row = client.get("/api/admin/analytics/attribution?days=30").json()[0]
    assert row["source"] == "kakao"
    assert row["signups"] == 1 and row["paid"] == 1 and row["revenue"] == 50000


def test_overview_paid_signups(client, SessionLocal):
    _seed(SessionLocal, event="pageview", path="/", session_id="s1", ip_hash=hash_ip("s1"))
    _seed(SessionLocal, event="signup_start", path="/s", user_id=1, session_id="s1")
    _seed(SessionLocal, event="signup_start", path="/s", user_id=2, session_id="s1")
    _seed_payment(SessionLocal, user_id=2, amount=99000)

    ov = client.get("/api/admin/analytics/overview?days=30").json()
    assert ov["signups"] == 2
    assert ov["paid_signups"] == 1
    assert ov["paid_rate"] == pytest.approx(0.5)


def test_overview_paid_zero_when_no_payments(client, SessionLocal):
    """결제 없으면 0 — 빈 상태를 정직하게 반환(§178)."""
    _seed(SessionLocal, event="signup_start", path="/s", user_id=1)
    ov = client.get("/api/admin/analytics/overview?days=30").json()
    assert ov["paid_signups"] == 0 and ov["paid_rate"] == 0.0


# ══════════════════════════════════════════════════════════════════════════════
# P01 — 상담 리드 유입경로 집계 (2026-07 6차)
# ══════════════════════════════════════════════════════════════════════════════
def test_leads_by_source(client, SessionLocal):
    """consult_lead 이벤트를 유입경로별로 집계하고 매칭회원 수도 센다."""
    # google 채널에서 상담 2건 (하나는 기존회원 user_id=1 매칭, 하나는 미매칭)
    _seed(SessionLocal, event="consult_lead", path="/consult/submit", user_id=1, utm_source="google", utm_medium="cpc")
    _seed(SessionLocal, event="consult_lead", path="/consult/submit", utm_source="google", utm_medium="cpc")
    # naver 채널 상담 1건(미매칭)
    _seed(SessionLocal, event="consult_lead", path="/consult/submit", utm_source="naver")
    # 유입정보 없는 상담 → direct
    _seed(SessionLocal, event="consult_lead", path="/consult/submit")
    # signup_start 는 리드 집계에 섞이면 안 됨
    _seed(SessionLocal, event="signup_start", path="/s", user_id=9, utm_source="google")

    rows = client.get("/api/admin/analytics/leads?days=30").json()
    by_source = {r["source"]: r for r in rows}

    assert by_source["google"]["leads"] == 2
    assert by_source["google"]["matched_members"] == 1   # user_id=1 만 매칭
    assert by_source["naver"]["leads"] == 1
    assert by_source["naver"]["matched_members"] == 0
    assert by_source["direct"]["leads"] == 1
    # signup_start 는 제외 → google leads 가 3이 아니라 2
    assert sum(r["leads"] for r in rows) == 4


def test_leads_empty_returns_empty_list(client):
    """상담 리드 없으면 빈 배열(§178)."""
    assert client.get("/api/admin/analytics/leads?days=30").json() == []
