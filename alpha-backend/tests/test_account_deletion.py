"""계정 삭제(탈퇴) DELETE /api/auth/me 테스트 (2026-07-12).

Apple 심사 가이드라인 5.1.1(v) — 앱 내 계정 삭제 요건.

검증 항목:
  1. 비밀번호 재확인 성공 → {"deleted": true} + soft delete(is_active=False) + PII 마스킹
  2. 잘못된 비밀번호 → 403, 계정 불변
  3. 삭제 후 기존 아이디/비번 재로그인 차단 (401)
  4. 삭제 후 기존 access 토큰 즉시 무효 (token_version bump + is_active 체크)
  5. 삭제 후 기존 refresh 토큰 무효 (401)
  6. admin 계정 자기삭제 금지 (400)
  7. 거래기록(Order)/라이센스(License) 법정 보존 — 삭제·변경 없음
  8. 소셜 연동 계정 — confirm="삭제" 로 대체 확인 성공
  9. 소셜 연동 계정 — confirm 불일치 400
  10. 비번도 confirm 도 없는 일반 계정 → 400
  11. 비번을 보낸 소셜 계정 — 비번 검증 우선(틀리면 confirm 무시하고 403)
  12. 토큰 없는 요청 → 401/403
  13. 매매 리소스 정지 — 인스턴스 stopped / 활성 예약전략 cancelled / 증권사 키 비활성

인메모리 SQLite + 실제 JWT(get_current_user 실경로)로 검증한다.
"""
import pytest
from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_user
from app.models.models import (
    User,
    SocialAccount,
    Order,
    License,
    TrialRegistration,
    TradingInstance,
    ScheduledStrategy,
)
from app.models.broker_credential import BrokerCredential
from app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    create_refresh_token,
)
from app.api.routes.auth import router as auth_router

# 인증/토큰 무효화 자체를 검증하므로 conftest 의 인증 override 를 받지 않는다.
pytestmark = pytest.mark.real_auth


# ── fixtures (test_password_phone_change.py 패턴) ────────────────────────────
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
def app(db_engine, SessionLocal):
    app = FastAPI()
    app.include_router(auth_router)

    # 삭제 후 기존 access 토큰이 전 라우트에서 죽는지 확인할 프로브
    @app.get("/probe")
    def probe(user: User = Depends(get_current_user)):
        return {"uid": user.id}

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    yield app
    app.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


def _make_user(SessionLocal, username="tester", password="secret123",
               is_admin=False, social=False, with_registration=False):
    """유저(+선택: 소셜연동/가입기록) 생성 → uid 반환."""
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=f"{username}@example.com",
            hashed_password=get_password_hash(password),
            full_name="홍길동",
            is_admin=is_admin,
            telegram_chat_id="12345",
            totp_secret="BASE32SECRET",
            totp_enabled=True,
        )
        s.add(u)
        s.flush()
        uid = u.id
        if social:
            s.add(SocialAccount(user_id=uid, provider="kakao", provider_id=f"k-{uid}"))
        if with_registration:
            s.add(TrialRegistration(
                user_id=uid, full_name="홍길동", email=u.email,
                phone="01012345678", broker="한국투자증권",
            ))
        s.commit()
        return uid
    finally:
        s.close()


def _token_for(SessionLocal, uid):
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        tv = int(getattr(u, "token_version", 0) or 0)
        access = create_access_token({"sub": str(u.id), "username": u.username, "tv": tv})
        refresh = create_refresh_token({"sub": str(u.id), "tv": tv})
        return access, refresh
    finally:
        s.close()


def _delete_me(client, access, body):
    return client.request(
        "DELETE", "/api/auth/me",
        json=body,
        headers={"Authorization": f"Bearer {access}"},
    )


# ── 1. 삭제 성공 + soft delete + PII 마스킹 ──────────────────────────────────
def test_delete_success_soft_delete_and_pii_masked(client, SessionLocal):
    uid = _make_user(SessionLocal, with_registration=True)
    access, _ = _token_for(SessionLocal, uid)

    r = _delete_me(client, access, {"password": "secret123"})
    assert r.status_code == 200
    assert r.json() == {"deleted": True, "trading_halted": True}

    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        assert u.is_active is False
        assert u.token_version == 1  # bump
        # PII 마스킹
        assert u.full_name == ""
        assert u.username == f"deleted_{uid}"
        assert u.email == f"deleted_{uid}@deleted.alpha-system.local"
        assert u.telegram_chat_id is None
        assert u.totp_secret is None and u.totp_enabled is False
        # 기존 비밀번호는 더 이상 유효하지 않다 (무작위 재해시)
        assert not verify_password("secret123", u.hashed_password)
        # 가입기록(연락처) 마스킹
        reg = s.query(TrialRegistration).filter(TrialRegistration.user_id == uid).first()
        assert reg.phone == "" and reg.full_name == "탈퇴회원"
    finally:
        s.close()


# ── 2. 잘못된 비밀번호 → 403, 불변 ──────────────────────────────────────────
def test_delete_wrong_password_403(client, SessionLocal):
    uid = _make_user(SessionLocal)
    access, _ = _token_for(SessionLocal, uid)

    r = _delete_me(client, access, {"password": "wrong-pass"})
    assert r.status_code == 403

    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        assert u.is_active is True
        assert u.username == "tester"
        assert u.token_version == 0
    finally:
        s.close()


# ── 3. 삭제 후 재로그인 차단 ─────────────────────────────────────────────────
def test_deleted_user_relogin_blocked(client, SessionLocal):
    uid = _make_user(SessionLocal)
    access, _ = _token_for(SessionLocal, uid)
    assert _delete_me(client, access, {"password": "secret123"}).status_code == 200

    r = client.post("/api/auth/login", json={"username": "tester", "password": "secret123"})
    assert r.status_code in (401, 403)


# ── 4. 삭제 후 기존 access 토큰 즉시 무효 (전 세션 무효화) ───────────────────
def test_deleted_user_old_access_token_invalidated(client, SessionLocal):
    uid = _make_user(SessionLocal)
    access, _ = _token_for(SessionLocal, uid)

    ok = client.get("/probe", headers={"Authorization": f"Bearer {access}"})
    assert ok.status_code == 200 and ok.json()["uid"] == uid

    assert _delete_me(client, access, {"password": "secret123"}).status_code == 200

    dead = client.get("/probe", headers={"Authorization": f"Bearer {access}"})
    assert dead.status_code == 401


# ── 5. 삭제 후 기존 refresh 토큰 무효 ────────────────────────────────────────
def test_deleted_user_refresh_token_invalidated(client, SessionLocal):
    uid = _make_user(SessionLocal)
    access, refresh = _token_for(SessionLocal, uid)
    assert _delete_me(client, access, {"password": "secret123"}).status_code == 200

    r = client.post("/api/auth/refresh", json={"refresh_token": refresh})
    assert r.status_code == 401


# ── 6. admin 자기삭제 금지 ───────────────────────────────────────────────────
def test_admin_cannot_self_delete(client, SessionLocal):
    uid = _make_user(SessionLocal, username="adminboss", is_admin=True)
    access, _ = _token_for(SessionLocal, uid)

    r = _delete_me(client, access, {"password": "secret123"})
    assert r.status_code == 400
    assert "관리자" in r.json()["detail"]

    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        assert u.is_active is True
    finally:
        s.close()


# ── 7. 거래기록/라이센스 법정 보존 ───────────────────────────────────────────
def test_orders_and_licenses_preserved(client, SessionLocal):
    uid = _make_user(SessionLocal)
    s = SessionLocal()
    try:
        s.add(Order(
            user_id=uid, order_number="ORD-0001", stock_code="005930",
            stock_name="삼성전자", order_type="BUY", order_price=70000.0,
            order_quantity=10, status="EXECUTED",
        ))
        s.add(License(user_id=uid, license_key="LIC-TEST-0001", type="pro", status="active"))
        s.commit()
    finally:
        s.close()

    access, _ = _token_for(SessionLocal, uid)
    assert _delete_me(client, access, {"password": "secret123"}).status_code == 200

    s = SessionLocal()
    try:
        o = s.query(Order).filter(Order.user_id == uid).all()
        assert len(o) == 1
        assert o[0].order_number == "ORD-0001" and o[0].stock_name == "삼성전자"
        lic = s.query(License).filter(License.user_id == uid).all()
        assert len(lic) == 1 and lic[0].license_key == "LIC-TEST-0001"
    finally:
        s.close()


# ── 8~9. 소셜 연동 계정 — confirm 대체 확인 ──────────────────────────────────
def test_social_account_confirm_delete(client, SessionLocal):
    uid = _make_user(SessionLocal, username="kakao_user", social=True)
    access, _ = _token_for(SessionLocal, uid)

    r = _delete_me(client, access, {"confirm": "삭제"})
    assert r.status_code == 200 and r.json() == {"deleted": True, "trading_halted": True}

    s = SessionLocal()
    try:
        assert s.query(User).filter(User.id == uid).first().is_active is False
    finally:
        s.close()


def test_social_account_wrong_confirm_400(client, SessionLocal):
    uid = _make_user(SessionLocal, username="kakao_user2", social=True)
    access, _ = _token_for(SessionLocal, uid)

    r = _delete_me(client, access, {"confirm": "아니오"})
    assert r.status_code == 400

    r2 = _delete_me(client, access, {})
    assert r2.status_code == 400

    s = SessionLocal()
    try:
        assert s.query(User).filter(User.id == uid).first().is_active is True
    finally:
        s.close()


# ── 10. 일반 계정 — 비번 없이 400 (confirm 으로 우회 불가) ───────────────────
def test_regular_account_requires_password(client, SessionLocal):
    uid = _make_user(SessionLocal, username="nopass_body")
    access, _ = _token_for(SessionLocal, uid)

    assert _delete_me(client, access, {}).status_code == 400
    # 소셜 연동이 없는 계정은 confirm="삭제" 로도 우회할 수 없다
    assert _delete_me(client, access, {"confirm": "삭제"}).status_code == 400


# ── 11. 소셜 계정이라도 비번을 보냈으면 비번 검증 우선 ───────────────────────
def test_social_password_takes_priority(client, SessionLocal):
    uid = _make_user(SessionLocal, username="kakao_user3", social=True)
    access, _ = _token_for(SessionLocal, uid)

    # 틀린 비번 + 올바른 confirm → 비번 검증이 우선이므로 403
    r = _delete_me(client, access, {"password": "wrong", "confirm": "삭제"})
    assert r.status_code == 403

    # 올바른 비번 → 성공
    r2 = _delete_me(client, access, {"password": "secret123"})
    assert r2.status_code == 200


# ── 12. 무토큰 요청 차단 ─────────────────────────────────────────────────────
def test_delete_without_token_unauthorized(client, SessionLocal):
    r = client.request("DELETE", "/api/auth/me", json={"password": "x"})
    assert r.status_code in (401, 403)


# ── 13. 매매 리소스 정지 (탈퇴 계정의 자동 실행 차단) ────────────────────────
def test_trading_resources_deactivated(client, SessionLocal):
    uid = _make_user(SessionLocal, username="trader1")
    s = SessionLocal()
    try:
        inst = TradingInstance(
            user_id=uid, name="본계좌", broker_type="korea_investment",
            asset_class="stock", account_no="12345678-01", status="running",
        )
        s.add(inst)
        s.flush()
        now = datetime.now(timezone.utc)
        s.add(ScheduledStrategy(
            user_id=uid, instance_id=inst.id, asset_class="stock",
            symbol="005930", status="pending_entry",
            expires_at=now + timedelta(days=3), user_consent_at=now,
        ))
        s.add(ScheduledStrategy(
            user_id=uid, instance_id=inst.id, asset_class="stock",
            symbol="000660", status="exited",  # 이미 종료된 전략은 그대로
            expires_at=now + timedelta(days=3), user_consent_at=now,
        ))
        s.add(BrokerCredential(
            user_id=uid, broker_code="korea_investment",
            encrypted_app_key="enc", encrypted_app_secret="enc",
            is_active=True, auto_login=True,
        ))
        s.commit()
    finally:
        s.close()

    access, _ = _token_for(SessionLocal, uid)
    assert _delete_me(client, access, {"password": "secret123"}).status_code == 200

    s = SessionLocal()
    try:
        inst = s.query(TradingInstance).filter(TradingInstance.user_id == uid).first()
        assert inst.status == "stopped"
        sts = {
            st.symbol: st.status
            for st in s.query(ScheduledStrategy).filter(ScheduledStrategy.user_id == uid).all()
        }
        assert sts["005930"] == "cancelled"   # 활성 전략은 취소
        assert sts["000660"] == "exited"      # 종료 기록은 불변 (보존)
        cred = s.query(BrokerCredential).filter(BrokerCredential.user_id == uid).first()
        assert cred.is_active is False and cred.auto_login is False
        # 암호화 키 원문 행은 파기하지 않는다 (soft delete)
        assert cred.encrypted_app_key == "enc"
    finally:
        s.close()


# ── 14~16. 탈퇴 = 실제로 매매 엔진을 끊는다 (2026-09-06 조각 ⓞ-1) ────────────
#   근거: DB 의 status 만 'stopped' 로 바꾸면 `instance_manager._runtime[id]` 의
#   asyncio task 는 계속 돈다(그 엔진은 status 를 읽지 않는다). 즉 탈퇴한 계정이
#   실계좌에서 주문을 계속 낼 수 있었다.
def _running_instances(SessionLocal, uid, n=1):
    s = SessionLocal()
    ids = []
    try:
        for i in range(n):
            inst = TradingInstance(
                user_id=uid, name=f"계좌{i}", broker_type="korea_investment",
                asset_class="stock", account_no=f"1234567{i}-01", status="running",
            )
            s.add(inst)
            s.flush()
            ids.append(inst.id)
        s.commit()
    finally:
        s.close()
    return ids


def test_delete_halts_running_trading_engines(client, SessionLocal, monkeypatch):
    """탈퇴하면 돌고 있던 매매 엔진을 인스턴스마다 실제로 끊는다."""
    uid = _make_user(SessionLocal, username="haltme")
    ids = _running_instances(SessionLocal, uid, n=2)

    called = []

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            called.append(iid)
            return {"halted": True, "reason": "halted"}

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    access, _ = _token_for(SessionLocal, uid)
    res = _delete_me(client, access, {"password": "secret123"})
    assert res.status_code == 200
    body = res.json()
    assert body["deleted"] is True
    assert body["trading_halted"] is True
    assert "warning" not in body
    # 상태만 바꾸고 지나가지 않았다 — 인스턴스마다 실제로 끊으러 갔다
    assert sorted(called) == sorted(ids)


def test_delete_reports_engines_it_could_not_halt(client, SessionLocal, monkeypatch):
    """★못 끊었으면 '탈퇴 완료' 라고 말하지 않는다(§178)★ 고객에게도 사실대로."""
    uid = _make_user(SessionLocal, username="haltfail")
    _running_instances(SessionLocal, uid, n=1)

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "timeout"}

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    alerted = []
    import app.api.routes.auth as auth_mod
    monkeypatch.setattr(
        auth_mod, "_notify_admin_halt_failure",
        lambda u, f, **k: alerted.append((u, f)),
    )

    access, _ = _token_for(SessionLocal, uid)
    res = _delete_me(client, access, {"password": "secret123"})
    assert res.status_code == 200
    body = res.json()
    # 계정 삭제 자체는 되돌리지 않는다 (Apple 5.1.1(v) 요건)
    assert body["deleted"] is True
    # 그러나 매매가 멈췄다고 말하지 않는다
    assert body["trading_halted"] is False
    assert "주문이 계속 나갈 수 있" in body["warning"]
    # 어드민에게 즉시 올린다 — 로그에만 남기면 아무도 안 본다
    assert alerted == [(uid, 1)]


def test_delete_does_not_alarm_when_nothing_was_running(client, SessionLocal, monkeypatch):
    """한 번도 켜지 않은 인스턴스는 실패로 세지 않는다 (없는 경보를 울리지 않는다)."""
    uid = _make_user(SessionLocal, username="neverran")
    _running_instances(SessionLocal, uid, n=1)

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "no_runtime"}

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    alerted = []
    import app.api.routes.auth as auth_mod
    monkeypatch.setattr(
        auth_mod, "_notify_admin_halt_failure",
        lambda u, f, **k: alerted.append((u, f)),
    )

    access, _ = _token_for(SessionLocal, uid)
    body = _delete_me(client, access, {"password": "secret123"}).json()
    assert body["trading_halted"] is True
    assert "warning" not in body
    assert alerted == []


def test_delete_survives_halt_crash_and_still_reports_it(client, SessionLocal, monkeypatch):
    """엔진 정지가 예외를 던져도 탈퇴는 되고, 못 끊은 사실은 숨기지 않는다."""
    uid = _make_user(SessionLocal, username="haltboom")
    _running_instances(SessionLocal, uid, n=1)

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            raise RuntimeError("loop gone")

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())
    import app.api.routes.auth as auth_mod
    monkeypatch.setattr(auth_mod, "_notify_admin_halt_failure", lambda u, f, **k: None)

    access, _ = _token_for(SessionLocal, uid)
    body = _delete_me(client, access, {"password": "secret123"}).json()
    assert body["deleted"] is True
    assert body["trading_halted"] is False

    s = SessionLocal()
    try:
        # 예외가 뒤따르는 PII/전략 처리를 통째로 날려먹지 않았다
        u = s.query(User).filter(User.id == uid).first()
        assert u.is_active is False
        inst = s.query(TradingInstance).filter(TradingInstance.user_id == uid).first()
        assert inst.status == "stopped"
    finally:
        s.close()


def test_admin_halt_alert_is_silent_without_telegram_env(monkeypatch):
    """텔레그램 설정이 없으면 아무 데도 보내지 않는다(그리고 터지지 않는다)."""
    import app.api.routes.auth as auth_mod
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("TELEGRAM_ALERT_CHAT_ID", raising=False)

    posted = []
    import httpx
    monkeypatch.setattr(httpx, "post", lambda *a, **k: posted.append(a))

    auth_mod._notify_admin_halt_failure(7, 2)
    assert posted == []


# ── 탈퇴하면 코인 스나이퍼 봇도 함께 멈춘다 (BACKLOG 조각 ⓞ-2ᵃ) ──────────────
# ★왜 따로 세는가★ 봇은 `sniper_registry`(메모리)의 별개 asyncio 루프라
#   `TradingInstance.status` 도 `User.is_active` 도 읽지 않는다. 인스턴스 엔진만
#   끊고 「매매를 멈췄다」고 하면 탈퇴한 계정의 봇이 거래소에서 실자금 주문을
#   계속 내는 동안 아무도 모른다(§178).
def test_delete_halts_coin_sniper_bots_too(client, SessionLocal, monkeypatch):
    """탈퇴하면 인스턴스마다 코인 봇도 실제로 멈추러 간다 — 청산은 하지 않는다."""
    uid = _make_user(SessionLocal, username="haltsniper")
    ids = _running_instances(SessionLocal, uid, n=2)

    sniped = []

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": True, "reason": "halted"}

        def halt_sniper_sync(self, db, iid, **kw):
            sniped.append((iid, kw.get("reason")))
            return {"was_running": True, "stopped": True, "still_running": False,
                    "outcome": "halted"}

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    access, _ = _token_for(SessionLocal, uid)
    body = _delete_me(client, access, {"password": "secret123"}).json()
    assert body["deleted"] is True
    assert body["trading_halted"] is True
    assert "warning" not in body
    # 인스턴스마다 빠짐없이 갔다
    assert sorted(i for i, _ in sniped) == sorted(ids)
    # ★잠금과 탈퇴를 같은 말로 적지 않는다★ 기록을 보는 사람이 둘을 갈라 봐야 한다
    assert {r for _, r in sniped} == {"account_deleted"}


def test_delete_reports_coin_bot_it_could_not_halt(client, SessionLocal, monkeypatch):
    """★못 멈췄으면 '탈퇴 완료' 라고 하지 않는다(§178)★ 엔진이 끊겼어도 마찬가지다."""
    uid = _make_user(SessionLocal, username="sniperfail")
    _running_instances(SessionLocal, uid, n=1)

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": True, "reason": "halted"}   # 엔진은 끊겼다

        def halt_sniper_sync(self, db, iid, **_kw):
            return {"was_running": True, "stopped": False, "still_running": True,
                    "outcome": "timeout"}                  # 봇은 아직 돈다

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    alerted = []
    import app.api.routes.auth as auth_mod
    monkeypatch.setattr(
        auth_mod, "_notify_admin_halt_failure",
        lambda u, f, **k: alerted.append((u, f, k.get("snipers_failed"))),
    )

    access, _ = _token_for(SessionLocal, uid)
    body = _delete_me(client, access, {"password": "secret123"}).json()
    assert body["deleted"] is True          # 계정 삭제는 되돌리지 않는다
    assert body["trading_halted"] is False  # 그러나 멈췄다고 말하지 않는다
    assert "코인 봇 1건" in body["warning"]
    assert "주문이 계속 나갈 수 있" in body["warning"]
    # 어드민에게 즉시 올린다 — 엔진 실패 0건, 봇 실패 1건을 갈라서 센다
    assert alerted == [(uid, 0, 1)]


def test_delete_does_not_alarm_for_accounts_that_never_ran_a_bot(
    client, SessionLocal, monkeypatch,
):
    """봇을 한 번도 안 켠 계좌로 없는 경보를 울리지 않는다."""
    uid = _make_user(SessionLocal, username="nobot")
    _running_instances(SessionLocal, uid, n=1)

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": False, "reason": "no_runtime"}

        def halt_sniper_sync(self, db, iid, **_kw):
            return {"was_running": False, "stopped": False, "still_running": False,
                    "outcome": "no_bot"}

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    alerted = []
    import app.api.routes.auth as auth_mod
    monkeypatch.setattr(
        auth_mod, "_notify_admin_halt_failure", lambda u, f, **k: alerted.append(u),
    )

    access, _ = _token_for(SessionLocal, uid)
    body = _delete_me(client, access, {"password": "secret123"}).json()
    assert body["trading_halted"] is True
    assert "warning" not in body
    assert alerted == []


def test_delete_still_halts_bot_when_engine_halt_crashes(client, SessionLocal, monkeypatch):
    """엔진 정지가 터져도 코인 봇 정지까지 건너뛰지 않는다 — 둘은 따로 돈다."""
    uid = _make_user(SessionLocal, username="enginecrash")
    ids = _running_instances(SessionLocal, uid, n=1)

    sniped = []

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            raise RuntimeError("loop gone")

        def halt_sniper_sync(self, db, iid, **_kw):
            sniped.append(iid)
            return {"was_running": True, "stopped": True, "still_running": False,
                    "outcome": "halted"}

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())
    import app.api.routes.auth as auth_mod
    monkeypatch.setattr(auth_mod, "_notify_admin_halt_failure", lambda u, f, **k: None)

    access, _ = _token_for(SessionLocal, uid)
    body = _delete_me(client, access, {"password": "secret123"}).json()
    # 엔진은 못 끊었다고 말한다
    assert body["trading_halted"] is False
    assert "매매 엔진 1건" in body["warning"]
    # 그래도 봇에는 갔다 — 안 가면 탈퇴 계정의 봇이 계속 주문한다
    assert sniped == ids


def test_delete_survives_sniper_halt_crash(client, SessionLocal, monkeypatch):
    """봇 정지가 예외를 던져도 탈퇴 처리 자체는 끝난다.

    ★모르는 것을 실패로도 성공으로도 세지 않는다★ 여기서 터지면 봇이 돌던
    중이었는지조차 알 수 없다 — `halt_sniper_sync` 는 사유를 값으로 내도록
    돼 있고(예외를 안 던진다), 이 갈래는 그 계약이 깨졌을 때의 방어다.
    만료·어드민 정지 갈래(조각 ⓞ-2)와 같은 셈을 쓴다.
    """
    uid = _make_user(SessionLocal, username="sniperboom")
    _running_instances(SessionLocal, uid, n=1)

    class _MgrStub:
        def halt_runtime_sync(self, iid, **_k):
            return {"halted": True, "reason": "halted"}

        def halt_sniper_sync(self, db, iid, **_kw):
            raise RuntimeError("registry gone")

    import app.services.instance_manager as im
    monkeypatch.setattr(im, "instance_manager", _MgrStub())

    access, _ = _token_for(SessionLocal, uid)
    res = _delete_me(client, access, {"password": "secret123"})
    assert res.status_code == 200
    assert res.json()["deleted"] is True

    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        assert u.is_active is False
        inst = s.query(TradingInstance).filter(TradingInstance.user_id == uid).first()
        assert inst.status == "stopped"
    finally:
        s.close()


def test_admin_alert_lists_only_what_actually_failed(monkeypatch):
    """텔레그램 본문은 실제로 못 끊은 것만 적는다 — 0건을 줄로 적지 않는다."""
    import app.api.routes.auth as auth_mod
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "c")

    sent = []
    import httpx
    monkeypatch.setattr(httpx, "post", lambda *a, **k: sent.append(k.get("json", {})))

    auth_mod._notify_admin_halt_failure(7, 0, snipers_failed=3)
    assert len(sent) == 1
    text = sent[0]["text"]
    assert "못 멈춘 코인 봇: 3건" in text
    assert "매매 엔진" not in text     # 안 일어난 일을 적지 않는다
    assert "uid: 7" in text
