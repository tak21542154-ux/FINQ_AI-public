"""완성형 CRM 어드민 API 테스트 (2026-07-12).

대상: app/api/routes/crm_admin.py (prefix /api/admin/crm)
검증:
  - 인증: 모든 엔드포인트 미인증 시 401/403 (get_current_admin 게이트)
  - summary: 단계/전환/이탈/at-risk/매출/활성 집계
  - customers: stage/risk/q/plan 필터 + 서버 페이지네이션 + lifecycle 없는 유저 포함
  - stage: 단계 이동 + manual 터치포인트 자동 기록 + 유효성 400
  - notes: 메모 갱신(없으면 lifecycle 생성)
  - automations: 목록 / 토글 / 생성 / action_key 중복 409

실 DB(인메모리 SQLite, StaticPool — test_password_reset.py 패턴)로 집계·조인·페이지 실동작 검증.
get_current_admin 은 dependency_overrides 로 관리자 주입.

주의: conftest.py override_auth 픽스처가 테스트명에 'unauthorized'/'requires_admin' 등 힌트가
없으면 새 FastAPI 앱에 관리자 인증을 자동 주입한다. 미인증(401/403) 검증 테스트는
반드시 힌트가 포함된 이름을 써서 자동주입을 회피한다.
"""
import pytest
from datetime import datetime, timezone, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_admin
from app.models.models import User, License
from app.models.crm import CustomerLifecycle, CustomerTouchpoint, AutomationAction
from app.models.payment import Payment
from app.api.routes.crm_admin import router


def _naive_utc(delta_days: float = 0.0) -> datetime:
    """naive UTC 시각 (SQLite DateTime 저장/비교 tz 혼용 회피)."""
    return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=delta_days)


# ── DB fixtures ────────────────────────────────────────────────────────────────
@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def SessionLocal(db_engine):
    return sessionmaker(bind=db_engine)


@pytest.fixture
def admin_user():
    u = User()
    u.id = 999
    u.username = "adminuser"
    u.email = "admin@alpha.com"
    u.hashed_password = "x"
    u.is_active = True
    u.is_admin = True
    return u


def _build_app(SessionLocal, admin=None):
    app = FastAPI()
    app.include_router(router)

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
def client(SessionLocal, admin_user):
    """관리자 인증 주입된 클라이언트."""
    app = _build_app(SessionLocal, admin=admin_user)
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def anon_client(SessionLocal):
    """관리자 미주입 클라이언트 — 실 get_current_admin 게이트 검증용.

    (테스트명에 'unauthorized'/'requires_admin' 힌트가 있어야 conftest 자동주입이 skip 됨)
    """
    app = _build_app(SessionLocal, admin=None)
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c
    app.dependency_overrides.clear()


# ── seed helpers ─────────────────────────────────────────────────────────────
def _seed_user(SessionLocal, uid, username, full_name=None, email=None):
    s = SessionLocal()
    try:
        u = User(
            id=uid,
            username=username,
            email=email or f"{username}@alpha.com",
            hashed_password="x",
            full_name=full_name,
            is_active=True,
            is_admin=False,
        )
        s.add(u)
        s.commit()
    finally:
        s.close()


def _seed_lifecycle(SessionLocal, uid, stage="visitor", churn=0, total_paid=0,
                    total_orders=0, last_login_at=None, notes=None):
    s = SessionLocal()
    try:
        lc = CustomerLifecycle(
            user_id=uid,
            current_stage=stage,
            churn_risk_score=churn,
            total_paid=total_paid,
            total_orders=total_orders,
            last_login_at=last_login_at,
            notes=notes,
        )
        s.add(lc)
        s.commit()
    finally:
        s.close()


def _seed_license(SessionLocal, uid, ltype="trial", end_date=None, key=None):
    s = SessionLocal()
    try:
        lic = License(
            user_id=uid,
            license_key=key or f"KEY-{uid}-{ltype}",
            type=ltype,
            end_date=end_date,
        )
        s.add(lic)
        s.commit()
    finally:
        s.close()


def _seed_payment(SessionLocal, uid, amount, status="done", oid=None):
    """결제 원장 1건 삽입(진실원본). amount 는 원(KRW)."""
    s = SessionLocal()
    try:
        p = Payment(
            user_id=uid,
            order_id=oid or f"ord-{uid}-{status}-{amount}",
            order_name="테스트 플랜",
            amount=amount,
            status=status,
            plan_type="pro",
        )
        s.add(p)
        s.commit()
    finally:
        s.close()


def _seed_automation(SessionLocal, action_key, trigger_stage="trial", channel="sms",
                     template="안녕하세요", offset=0, is_active=1):
    s = SessionLocal()
    try:
        a = AutomationAction(
            action_key=action_key,
            trigger_stage=trigger_stage,
            trigger_offset_hours=offset,
            channel=channel,
            template=template,
            is_active=is_active,
        )
        s.add(a)
        s.commit()
        s.refresh(a)
        return a.id
    finally:
        s.close()


def _get_lifecycle(SessionLocal, uid):
    s = SessionLocal()
    try:
        return s.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == uid).first()
    finally:
        s.close()


def _get_touchpoints(SessionLocal, uid):
    s = SessionLocal()
    try:
        return s.query(CustomerTouchpoint).filter(CustomerTouchpoint.user_id == uid).all()
    finally:
        s.close()


# ══════════════════════════════════════════════════════════════════════════════
# 인증 게이트 (미인증 401/403)
# ══════════════════════════════════════════════════════════════════════════════
class TestAuthRequired:
    def test_all_endpoints_require_admin_unauthorized(self, anon_client):
        """미인증 요청은 모든 CRM 엔드포인트에서 401/403."""
        assert anon_client.get("/api/admin/crm/summary").status_code in (401, 403)
        assert anon_client.get("/api/admin/crm/customers").status_code in (401, 403)
        assert anon_client.patch(
            "/api/admin/crm/user/1/stage", json={"stage": "paid"}
        ).status_code in (401, 403)
        assert anon_client.patch(
            "/api/admin/crm/user/1/notes", json={"notes": "x"}
        ).status_code in (401, 403)
        assert anon_client.get("/api/admin/crm/automations").status_code in (401, 403)
        assert anon_client.patch(
            "/api/admin/crm/automations/1", json={"is_active": False}
        ).status_code in (401, 403)
        assert anon_client.post(
            "/api/admin/crm/automations",
            json={
                "action_key": "k", "trigger_stage": "trial",
                "channel": "sms", "template": "t", "is_active": True,
            },
        ).status_code in (401, 403)


# ══════════════════════════════════════════════════════════════════════════════
# SUMMARY
# ══════════════════════════════════════════════════════════════════════════════
class TestSummary:
    def _seed(self, SessionLocal):
        # user1 trial, churn70, paid10, 최근로그인
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "trial", churn=70, total_paid=10, last_login_at=_naive_utc(0))
        # user2 paid, churn40, paid30, 최근로그인
        _seed_user(SessionLocal, 2, "bob")
        _seed_lifecycle(SessionLocal, 2, "paid", churn=40, total_paid=30, last_login_at=_naive_utc(0))
        # user3 active, churn80, paid50, 8일전 로그인(비활성)
        _seed_user(SessionLocal, 3, "carol")
        _seed_lifecycle(SessionLocal, 3, "active", churn=80, total_paid=50, last_login_at=_naive_utc(-8))
        # user4 churned, churn90
        _seed_user(SessionLocal, 4, "dave")
        _seed_lifecycle(SessionLocal, 4, "churned", churn=90, total_paid=0)
        # user5 visitor, churn10
        _seed_user(SessionLocal, 5, "erin")
        _seed_lifecycle(SessionLocal, 5, "visitor", churn=10, total_paid=0)

    def test_summary_aggregates(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/summary")
        assert r.status_code == 200
        d = r.json()
        assert d["total_customers"] == 5
        assert d["by_stage"]["trial"] == 1
        assert d["by_stage"]["paid"] == 1
        assert d["by_stage"]["active"] == 1
        assert d["by_stage"]["churned"] == 1
        assert d["by_stage"]["visitor"] == 1
        assert d["by_stage"]["lead"] == 0          # 없는 단계도 0으로 노출
        assert d["trial_count"] == 1
        assert d["paid_count"] == 2                # paid + active
        assert d["conversion_rate"] == 66.7        # 2 / (1+2) * 100
        assert d["churned_count"] == 1
        assert d["churn_rate"] == 20.0             # 1 / 5 * 100
        assert d["at_risk_count"] == 3             # churn>=60 : 70,80,90
        assert d["avg_churn_risk"] == 58.0         # (70+40+80+90+10)/5
        assert d["total_revenue"] == 90            # 10+30+50
        assert d["active_last_7d"] == 2            # alice, bob (carol 8일전 제외)

    def test_summary_empty_is_honest_zeros(self, client, SessionLocal):
        """데이터 없으면 0/빈 집계 (§178 정직 — 가짜 수치 금지)."""
        r = client.get("/api/admin/crm/summary")
        assert r.status_code == 200
        d = r.json()
        assert d["total_customers"] == 0
        assert d["conversion_rate"] == 0.0
        assert d["churn_rate"] == 0.0
        assert d["avg_churn_risk"] == 0.0
        assert d["total_revenue"] == 0
        assert d["revenue_krw"] == 0
        assert d["paying_customers"] == 0
        assert d["at_risk_count"] == 0
        assert all(v == 0 for v in d["by_stage"].values())

    def test_summary_revenue_from_payment_ledger(self, client, SessionLocal):
        """실매출(revenue_krw)·유료회원(paying_customers)은 결제 원장(status='done') 기준.

        total_paid(만원, 수기)와 별개로 Toss 자동결제 등 실결제를 정확히 반영한다.
        """
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "paid", total_paid=0)   # 수기 total_paid=0 이어도
        _seed_user(SessionLocal, 2, "bob")
        _seed_lifecycle(SessionLocal, 2, "active", total_paid=0)

        _seed_payment(SessionLocal, 1, 99000, oid="a1")          # alice 결제
        _seed_payment(SessionLocal, 1, 99000, oid="a2")          # alice 재결제(합산·회원 1명)
        _seed_payment(SessionLocal, 2, 50000, oid="b1")          # bob 결제
        _seed_payment(SessionLocal, 2, 50000, status="failed", oid="b2")  # 실패 → 제외(§178)

        d = client.get("/api/admin/crm/summary").json()
        assert d["revenue_krw"] == 248000        # 99000+99000+50000 (실패 제외)
        assert d["paying_customers"] == 2         # alice, bob (중복결제는 1명)
        assert d["total_revenue"] == 0            # 수기 total_paid 은 여전히 0(별개 지표)


# ══════════════════════════════════════════════════════════════════════════════
# CUSTOMERS
# ══════════════════════════════════════════════════════════════════════════════
class TestCustomers:
    def _seed(self, SessionLocal):
        # alice: trial, high(70), plan=pro
        _seed_user(SessionLocal, 1, "alice", full_name="앨리스")
        _seed_lifecycle(SessionLocal, 1, "trial", churn=70, total_paid=10, total_orders=2)
        _seed_license(SessionLocal, 1, "pro", end_date=_naive_utc(30))
        # bob: paid, med(40), plan=vip
        _seed_user(SessionLocal, 2, "bob", full_name="밥")
        _seed_lifecycle(SessionLocal, 2, "paid", churn=40, total_paid=30, total_orders=5)
        _seed_license(SessionLocal, 2, "vip", end_date=_naive_utc(60))
        # carol: active, low(10), plan=trial
        _seed_user(SessionLocal, 3, "carol", full_name="캐롤")
        _seed_lifecycle(SessionLocal, 3, "active", churn=10, total_paid=50, total_orders=9)
        _seed_license(SessionLocal, 3, "trial", end_date=_naive_utc(3))
        # dave: lifecycle/license 없음 → stage=visitor 기본, risk low, plan None
        _seed_user(SessionLocal, 4, "dave", full_name="데이브")
        # erin: churned, high(90), full_name '에린 김', plan=pro, 라이센스 2건(최신만 조인)
        _seed_user(SessionLocal, 5, "erin", full_name="에린 김")
        _seed_lifecycle(SessionLocal, 5, "churned", churn=90, total_paid=0, total_orders=1)
        _seed_license(SessionLocal, 5, "starter", end_date=_naive_utc(-5), key="KEY-5-old")
        _seed_license(SessionLocal, 5, "pro", end_date=_naive_utc(10), key="KEY-5-new")

    def test_list_all_includes_lifecycleless_user(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers")
        assert r.status_code == 200
        d = r.json()
        assert d["total"] == 5
        assert len(d["items"]) == 5
        by_id = {it["user_id"]: it for it in d["items"]}
        # lifecycle 없는 dave → visitor 기본, plan None, risk low
        dave = by_id[4]
        assert dave["stage"] == "visitor"
        assert dave["plan"] is None
        assert dave["risk_level"] == "low"
        assert dave["churn_risk_score"] == 0
        # erin 은 최신 라이센스(pro)만 조인 (starter 아님) — 행 중복 없음
        erin = by_id[5]
        assert erin["plan"] == "pro"
        # risk_level 매핑
        assert by_id[1]["risk_level"] == "high"
        assert by_id[2]["risk_level"] == "med"
        assert by_id[3]["risk_level"] == "low"

    def test_filter_by_stage(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"stage": "trial"})
        assert r.status_code == 200
        d = r.json()
        assert d["total"] == 1
        assert d["items"][0]["user_id"] == 1

    def test_filter_stage_visitor_includes_lifecycleless(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"stage": "visitor"})
        assert r.status_code == 200
        d = r.json()
        # dave(lifecycle 없음)만 visitor
        assert d["total"] == 1
        assert d["items"][0]["user_id"] == 4

    def test_filter_by_risk_high(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"risk": "high"})
        d = r.json()
        assert d["total"] == 2
        assert {it["user_id"] for it in d["items"]} == {1, 5}

    def test_filter_by_risk_low_includes_null_score(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"risk": "low"})
        d = r.json()
        # carol(10) + dave(0/lifecycle 없음)
        assert d["total"] == 2
        assert {it["user_id"] for it in d["items"]} == {3, 4}

    def test_search_q_by_fullname(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"q": "에린"})
        d = r.json()
        assert d["total"] == 1
        assert d["items"][0]["user_id"] == 5

    def test_search_q_by_username(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"q": "ali"})
        d = r.json()
        assert d["total"] == 1
        assert d["items"][0]["username"] == "alice"

    def test_filter_by_plan(self, client, SessionLocal):
        self._seed(SessionLocal)
        r = client.get("/api/admin/crm/customers", params={"plan": "pro"})
        d = r.json()
        assert d["total"] == 2
        assert {it["user_id"] for it in d["items"]} == {1, 5}

    def test_pagination(self, client, SessionLocal):
        self._seed(SessionLocal)
        r1 = client.get("/api/admin/crm/customers", params={"page": 1, "page_size": 2})
        d1 = r1.json()
        assert d1["total"] == 5
        assert d1["page"] == 1
        assert d1["page_size"] == 2
        assert len(d1["items"]) == 2
        r3 = client.get("/api/admin/crm/customers", params={"page": 3, "page_size": 2})
        d3 = r3.json()
        assert d3["total"] == 5
        assert len(d3["items"]) == 1  # 5건 → 3페이지엔 1건


# ══════════════════════════════════════════════════════════════════════════════
# STAGE 이동
# ══════════════════════════════════════════════════════════════════════════════
class TestStageUpdate:
    def test_stage_move_creates_touchpoint(self, client, SessionLocal):
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "trial", churn=20)
        r = client.patch("/api/admin/crm/user/1/stage", json={"stage": "paid"})
        assert r.status_code == 200
        d = r.json()
        assert d["old_stage"] == "trial"
        assert d["new_stage"] == "paid"
        # DB 반영
        lc = _get_lifecycle(SessionLocal, 1)
        assert lc.current_stage == "paid"
        # 터치포인트 자동 기록
        tps = _get_touchpoints(SessionLocal, 1)
        assert len(tps) == 1
        tp = tps[0]
        assert tp.channel == "manual"
        assert tp.direction == "out"
        assert "단계 변경" in tp.content
        assert "trial" in tp.content and "paid" in tp.content
        assert tp.created_by == "adminuser"  # 관리자 username

    def test_stage_move_creates_lifecycle_when_missing(self, client, SessionLocal):
        _seed_user(SessionLocal, 7, "frank")  # lifecycle 없음
        r = client.patch("/api/admin/crm/user/7/stage", json={"stage": "consult"})
        assert r.status_code == 200
        d = r.json()
        assert d["old_stage"] == "visitor"     # 기본값
        assert d["new_stage"] == "consult"
        lc = _get_lifecycle(SessionLocal, 7)
        assert lc is not None
        assert lc.current_stage == "consult"

    def test_stage_invalid_returns_400(self, client, SessionLocal):
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "trial")
        r = client.patch("/api/admin/crm/user/1/stage", json={"stage": "nonsense"})
        assert r.status_code == 400

    def test_stage_unknown_user_returns_404(self, client, SessionLocal):
        r = client.patch("/api/admin/crm/user/12345/stage", json={"stage": "paid"})
        assert r.status_code == 404


# ══════════════════════════════════════════════════════════════════════════════
# NOTES
# ══════════════════════════════════════════════════════════════════════════════
class TestNotes:
    def test_notes_update_existing(self, client, SessionLocal):
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "trial", notes="old")
        r = client.patch("/api/admin/crm/user/1/notes", json={"notes": "VIP 상담 예정"})
        assert r.status_code == 200
        assert r.json()["notes"] == "VIP 상담 예정"
        lc = _get_lifecycle(SessionLocal, 1)
        assert lc.notes == "VIP 상담 예정"

    def test_notes_creates_lifecycle_when_missing(self, client, SessionLocal):
        _seed_user(SessionLocal, 8, "grace")  # lifecycle 없음
        r = client.patch("/api/admin/crm/user/8/notes", json={"notes": "신규 메모"})
        assert r.status_code == 200
        lc = _get_lifecycle(SessionLocal, 8)
        assert lc is not None
        assert lc.notes == "신규 메모"


# ══════════════════════════════════════════════════════════════════════════════
# AUTOMATIONS
# ══════════════════════════════════════════════════════════════════════════════
class TestAutomations:
    def test_list_automations(self, client, SessionLocal):
        _seed_automation(SessionLocal, "welcome_sms", trigger_stage="trial", is_active=1)
        _seed_automation(SessionLocal, "renew_email", trigger_stage="renew", is_active=0)
        r = client.get("/api/admin/crm/automations")
        assert r.status_code == 200
        d = r.json()
        assert d["total"] == 2
        keys = {it["action_key"]: it for it in d["items"]}
        assert keys["welcome_sms"]["is_active"] is True
        assert keys["renew_email"]["is_active"] is False
        # 전체 필드 노출
        assert set(["id", "action_key", "trigger_stage", "trigger_offset_hours",
                    "channel", "template", "is_active"]).issubset(keys["welcome_sms"].keys())

    def test_toggle_automation(self, client, SessionLocal):
        aid = _seed_automation(SessionLocal, "trial_d3", is_active=1)
        r = client.patch(f"/api/admin/crm/automations/{aid}", json={"is_active": False})
        assert r.status_code == 200
        assert r.json()["is_active"] is False
        # DB 반영
        s = SessionLocal()
        try:
            a = s.query(AutomationAction).filter(AutomationAction.id == aid).first()
            assert a.is_active == 0
        finally:
            s.close()

    def test_toggle_unknown_returns_404(self, client, SessionLocal):
        r = client.patch("/api/admin/crm/automations/99999", json={"is_active": True})
        assert r.status_code == 404

    def test_create_automation(self, client, SessionLocal):
        payload = {
            "action_key": "loyal_reward",
            "trigger_stage": "loyal",
            "trigger_offset_hours": 24,
            "channel": "email",
            "template": "감사합니다",
            "is_active": True,
        }
        r = client.post("/api/admin/crm/automations", json=payload)
        assert r.status_code == 201
        d = r.json()
        assert d["action_key"] == "loyal_reward"
        assert d["trigger_stage"] == "loyal"
        assert d["trigger_offset_hours"] == 24
        assert d["is_active"] is True
        # DB 반영
        s = SessionLocal()
        try:
            a = s.query(AutomationAction).filter(AutomationAction.action_key == "loyal_reward").first()
            assert a is not None
            assert a.channel == "email"
        finally:
            s.close()

    def test_create_duplicate_action_key_returns_409(self, client, SessionLocal):
        _seed_automation(SessionLocal, "welcome_sms")
        payload = {
            "action_key": "welcome_sms",
            "trigger_stage": "trial",
            "channel": "sms",
            "template": "중복",
            "is_active": True,
        }
        r = client.post("/api/admin/crm/automations", json=payload)
        assert r.status_code == 409

    def test_create_invalid_stage_returns_400(self, client, SessionLocal):
        payload = {
            "action_key": "bad_rule",
            "trigger_stage": "nonsense",
            "channel": "sms",
            "template": "x",
            "is_active": True,
        }
        r = client.post("/api/admin/crm/automations", json=payload)
        assert r.status_code == 400


# ══════════════════════════════════════════════════════════════════════════════
# L2 — 영업 funnel 실매출/실LTV (결제 원장 기준, admin_lifecycle.py)
# ══════════════════════════════════════════════════════════════════════════════
def _build_lifecycle_app(SessionLocal, admin):
    from app.api.routes.admin_lifecycle import router as lc_router
    app = FastAPI()
    app.include_router(lc_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_admin] = lambda: admin
    return app


@pytest.fixture
def lc_client(SessionLocal, admin_user):
    app = _build_lifecycle_app(SessionLocal, admin_user)
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


class TestFunnelRevenue:
    def test_funnel_ltv_from_payment_ledger(self, lc_client, SessionLocal):
        """funnel.ltv 에 결제 원장 기준 실매출/실LTV(원)가 실린다."""
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "paid", total_paid=0)
        _seed_user(SessionLocal, 2, "bob")
        _seed_lifecycle(SessionLocal, 2, "active", total_paid=0)

        _seed_payment(SessionLocal, 1, 100000, oid="a1")
        _seed_payment(SessionLocal, 2, 50000, oid="b1")
        _seed_payment(SessionLocal, 2, 50000, status="canceled", oid="b2")  # 제외

        ltv = lc_client.get("/api/admin/lifecycle/funnel").json()["ltv"]
        assert ltv["revenue_krw"] == 150000        # 100000+50000 (취소 제외)
        assert ltv["paying_customers"] == 2
        assert ltv["avg_ltv_krw"] == 75000.0       # 150000 / 2

    def test_funnel_ltv_zero_without_payments(self, lc_client, SessionLocal):
        """결제 없으면 0 정직 반환(§178)."""
        _seed_user(SessionLocal, 1, "alice")
        _seed_lifecycle(SessionLocal, 1, "trial")
        ltv = lc_client.get("/api/admin/lifecycle/funnel").json()["ltv"]
        assert ltv["revenue_krw"] == 0
        assert ltv["paying_customers"] == 0
        assert ltv["avg_ltv_krw"] == 0.0
