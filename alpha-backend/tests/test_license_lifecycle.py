"""D24 라이센스 수명주기 통합 테스트 (test_license_lifecycle.py)

발급 → 만료임박 → 만료잠금(+예약매매/인스턴스 정지) → 갱신 전체 흐름을
실제 in-memory SQLite DB 로 검증한다. 특히 ★만료 시 실주문 차단★:
만료 잠금 시 실행 중 ScheduledStrategy 와 TradingInstance 가 강제 정지되는지 확인.

외부 발송/실주문은 트리거하지 않는다(DB 상태 전환만 검증).
"""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


# ── in-memory DB 픽스처 ────────────────────────────────────────────────────

@pytest.fixture
def db():
    import main  # noqa: F401 — 모든 모델을 Base.metadata 에 등록
    import app.db.database as db_module

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    db_module.Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        db_module.Base.metadata.drop_all(bind=engine)


# ── 헬퍼: 실제 User / Instance / Strategy 생성 ─────────────────────────────

def _make_user(db, active=True):
    from app.models.models import User
    # ★타임스탬프를 "고유값"으로 쓰지 않는다(2026-10-17)★ 한 시험 안에서 이 함수를
    #   연달아 두 번 부르면(u1·u2) `datetime.now().timestamp()` 가 같은 값을 줄 수
    #   있다 — Windows 시계 분해능이 호출 두 번 사이 간격보다 성길 수 있어서다.
    #   `username`·`email` 둘 다 unique 라 그러면 둘째 삽입이 막히거나(IntegrityError)
    #   같은 식별자를 공유한 두 사용자가 생겨 아래 "다른 사용자는 영향 없어야
    #   한다" 류 시험이 간헐적으로 거짓 실패한다(전수 실행에서 실제로 봤다).
    #   이 저장소의 다른 시험 전부가 쓰는 `uuid.uuid4().hex[:8]` 로 맞춘다.
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"life_{suffix}",
        email=f"life_{suffix}@t.local",
        hashed_password="x",
        full_name="수명주기 테스트",
        is_active=active,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _make_running_instance(db, user_id):
    from app.models.models import TradingInstance
    inst = TradingInstance(
        user_id=user_id,
        name="테스트 인스턴스",
        broker_type="mock",
        account_no="00000000",
        status="running",
    )
    db.add(inst)
    db.commit()
    db.refresh(inst)
    return inst


def _make_active_strategy(db, user_id, instance_id, status="pending_entry"):
    from app.models.models import ScheduledStrategy
    now = datetime.now(timezone.utc)
    s = ScheduledStrategy(
        user_id=user_id,
        instance_id=instance_id,
        asset_class="stock",
        symbol="005930",
        status=status,
        expires_at=now + timedelta(days=3),
        user_consent_at=now,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


# ═══════════════════════════════════════════════════════════════════════════
# 1. 전체 수명주기: 발급 → 만료 → 잠금(+실주문 차단) → 갱신
# ═══════════════════════════════════════════════════════════════════════════

class TestFullLifecycle:
    def test_issue_expire_lock_renew(self, db):
        from app.services.license_service import (
            create_license,
            lock_expired_accounts,
            renew_license,
            is_license_valid,
        )
        from app.models.models import License, ScheduledStrategy, TradingInstance

        user = _make_user(db)

        # ── 발급 ──
        lic = create_license(db, user.id, license_type="trial", days=7)
        assert lic.status == "active"
        assert is_license_valid(db, user.id) is True

        # ── 실행 중 예약매매 + 인스턴스 준비 ──
        inst = _make_running_instance(db, user.id)
        strat = _make_active_strategy(db, user.id, inst.id, status="entered")

        # ── 만료 강제 (end_date 과거로) ──
        lic.end_date = datetime.now(timezone.utc) - timedelta(days=1)
        db.commit()

        # ── 잠금 처리 ──
        locked = lock_expired_accounts(db)
        assert locked == 1

        db.refresh(lic)
        db.refresh(user)
        db.refresh(strat)
        db.refresh(inst)

        # 라이센스 만료 + 잠금 시각 기록
        assert lic.status == "expired"
        assert lic.locked_at is not None
        # 계정 비활성화
        assert user.is_active is False
        # ★실주문 차단: 예약매매 취소 + 인스턴스 정지★
        assert strat.status == "cancelled"
        assert strat.exit_reason == "expired"
        assert inst.status == "stopped"
        # fail-closed 판정
        assert is_license_valid(db, user.id) is False

        # ── 갱신 ──
        new_lic = renew_license(db, user.id)
        assert new_lic.status == "active"
        db.refresh(lic)
        db.refresh(user)
        assert lic.status == "renewed"
        assert user.is_active is True
        assert is_license_valid(db, user.id) is True


# ═══════════════════════════════════════════════════════════════════════════
# 2. stop_user_trading — 실행 중인 것만 정지, 종료된 것은 불변
# ═══════════════════════════════════════════════════════════════════════════

class TestStopUserTrading:
    def test_stops_only_active(self, db):
        from app.services.license_service import stop_user_trading

        user = _make_user(db)
        inst = _make_running_instance(db, user.id)
        s_active = _make_active_strategy(db, user.id, inst.id, status="pending_entry")
        s_done = _make_active_strategy(db, user.id, inst.id, status="exited")

        result = stop_user_trading(db, user.id)
        db.commit()

        assert result["strategies_stopped"] == 1
        assert result["instances_stopped"] == 1

        db.refresh(s_active)
        db.refresh(s_done)
        db.refresh(inst)
        assert s_active.status == "cancelled"
        assert s_done.status == "exited"       # 이미 종료된 전략은 불변
        assert inst.status == "stopped"

    def test_no_active_trading_returns_zero(self, db):
        from app.services.license_service import stop_user_trading
        user = _make_user(db)
        result = stop_user_trading(db, user.id)
        # 2026-09-06: 실제로 돌던 엔진을 끊었는지도 함께 센다(runtimes_*).
        #   코인 스나이퍼 봇은 인스턴스 엔진과 별개로 도므로 따로 센다(snipers_*).
        # 2026-09-07: 잠긴 계정의 코인봇이 실주문을 계속 내던 구멍을 막으며(64c7bfabc)
        #   '정지 요청' 카운트가 추가됐다 — 봇 정지는 비동기 요청이라 '요청함'과
        #   '실제로 멈춤'을 따로 센다.
        assert result == {
            "strategies_stopped": 0,
            "instances_stopped": 0,
            "runtimes_halted": 0,
            "runtimes_failed": 0,
            "snipers_halted": 0,
            "snipers_failed": 0,
            "snipers_halt_requested": 0,
        }

    def test_other_users_trading_untouched(self, db):
        from app.services.license_service import stop_user_trading
        u1 = _make_user(db)
        u2 = _make_user(db)
        inst2 = _make_running_instance(db, u2.id)
        s2 = _make_active_strategy(db, u2.id, inst2.id, status="entered")

        stop_user_trading(db, u1.id)  # 다른 사용자 정지
        db.commit()
        db.refresh(s2)
        db.refresh(inst2)
        # u2 의 매매는 영향 없어야 함
        assert s2.status == "entered"
        assert inst2.status == "running"


# ═══════════════════════════════════════════════════════════════════════════
# 3. 자동 갱신(auto_renew) — 만료돼도 잠기지 않고 기간 연장
# ═══════════════════════════════════════════════════════════════════════════

class TestAutoRenew:
    def test_auto_renew_extends_not_locks(self, db):
        from app.services.license_service import create_license, lock_expired_accounts, is_license_valid

        user = _make_user(db)
        lic = create_license(db, user.id, license_type="starter", days=30)
        lic.auto_renew = True
        lic.end_date = datetime.now(timezone.utc) - timedelta(days=1)
        db.commit()

        locked = lock_expired_accounts(db)
        assert locked == 0  # 잠기지 않음

        db.refresh(lic)
        db.refresh(user)
        assert lic.status == "active"           # 여전히 활성
        # SQLite 는 tz-naive 로 되돌려주므로 UTC 로 정규화 후 비교
        end = lic.end_date
        if end.tzinfo is None:
            end = end.replace(tzinfo=timezone.utc)
        assert end > datetime.now(timezone.utc)  # 기간 연장됨
        assert user.is_active is True
        assert is_license_valid(db, user.id) is True


# ═══════════════════════════════════════════════════════════════════════════
# 4. 프로레이션(잔여기간 이월) 업그레이드
# ═══════════════════════════════════════════════════════════════════════════

class TestProration:
    def test_prorate_carries_remaining_days(self, db):
        from app.services.license_service import (
            create_license,
            upgrade_subscription,
            PLAN_DAYS,
            remaining_days,
        )

        user = _make_user(db)
        # 30일 스타터, 아직 잔여 존재
        old = create_license(db, user.id, license_type="starter", days=30)
        carry = remaining_days(old)
        assert carry > 0

        new_lic = upgrade_subscription(db, user.id, "pro", prorate=True)
        total = (new_lic.end_date - new_lic.start_date).days
        # pro 기본 + 이월된 잔여기간
        assert total >= PLAN_DAYS["pro"] + carry - 1

    def test_no_prorate_default_ignores_remaining(self, db):
        from app.services.license_service import create_license, upgrade_subscription, PLAN_DAYS

        user = _make_user(db)
        create_license(db, user.id, license_type="starter", days=30)
        new_lic = upgrade_subscription(db, user.id, "pro")  # prorate 기본 False
        total = (new_lic.end_date - new_lic.start_date).days
        assert abs(total - PLAN_DAYS["pro"]) <= 1


# ═══════════════════════════════════════════════════════════════════════════
# 5. remaining_days 경계
# ═══════════════════════════════════════════════════════════════════════════

class TestRemainingDays:
    def test_none_license(self):
        from app.services.license_service import remaining_days
        assert remaining_days(None) == 0

    def test_expired_returns_zero(self):
        from app.services.license_service import remaining_days
        from types import SimpleNamespace
        lic = SimpleNamespace(end_date=datetime.now(timezone.utc) - timedelta(days=5))
        assert remaining_days(lic) == 0

    def test_future(self):
        from app.services.license_service import remaining_days
        from types import SimpleNamespace
        lic = SimpleNamespace(end_date=datetime.now(timezone.utc) + timedelta(days=10, hours=1))
        assert remaining_days(lic) == 10
