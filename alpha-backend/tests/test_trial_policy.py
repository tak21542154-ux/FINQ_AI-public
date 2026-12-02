"""무료체험(trial) 정책 테스트 (2026-07-11).

정책:
  1. 무료체험 기간에는 인스턴스 무제한 생성 가능 (max_instances=None).
     — 유료 등급(starter 2 / pro 5) 제한은 그대로 유지.
  2. 무료체험은 기본 모의투자(mock):
     trial 등급이 실거래(is_mock=False)를 요청해도, 이번 요청에 API 키가 없고
     기존 등록 자격증명(BrokerCredential / ExchangeCredential / 실거래 인스턴스 키)도
     없으면 기본값을 mock 으로 전환한다.
     — 차단이 아니라 기본값: 실계좌 키를 등록한 사용자는 실매매 그대로 진행.
     — OCX(HTS 로그인 기반)는 API 키 개념이 없어 자격증명 보유로 간주.

실 DB(인메모리 SQLite — tests/test_password_reset.py 패턴)로 실동작을 검증한다.
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import User, License, TradingInstance
from app.models.broker_credential import BrokerCredential
from app.models.exchange_credential import ExchangeCredential
from app.core.encryption import generate_encryption_key
from app.services.instance_manager import (
    LICENSE_TIERS,
    InstanceManager,
    get_max_instances,
    has_real_broker_credentials,
)


# ── DB fixtures (인메모리 SQLite) ────────────────────────────────────────────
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
def db(db_engine):
    SessionLocal = sessionmaker(bind=db_engine)
    s = SessionLocal()
    try:
        yield s
    finally:
        s.close()


_seq = [0]


def _make_user(db, license_type="trial", username=None, is_admin=False):
    """일반 사용자 + 활성 라이센스 생성 (MASTER_USERNAMES 회피)."""
    _seq[0] += 1
    n = _seq[0]
    username = username or f"trial_user_{n}"
    u = User(
        username=username,
        email=f"{username}@alpha.test",
        hashed_password="x" * 20,
        full_name="테스터",
        is_admin=is_admin,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    if license_type:
        lic = License(
            user_id=u.id,
            license_key=f"KEY-{license_type}-{n}",
            type=license_type,
            status="active",
        )
        db.add(lic)
        db.commit()
    return u


def _create(mgr, db, user, *, name, account_no, is_mock, api_key="", connection_type="openapi"):
    return mgr.create_instance(
        db=db,
        user_id=user.id,
        name=name,
        broker_type="kiwoom",
        account_no=account_no,
        api_key=api_key,
        api_secret="s" if api_key else "",
        is_mock=is_mock,
        asset_class="stock",
        connection_type=connection_type,
    )


# ── 1. 인스턴스 수 제한 ──────────────────────────────────────────────────────
class TestTrialUnlimitedInstances:
    def test_trial_tier_max_is_none(self):
        """trial 등급 max_instances=None (무제한)."""
        assert LICENSE_TIERS["trial"]["max_instances"] is None
        assert get_max_instances("trial") is None

    def test_trial_can_create_many_instances(self, db):
        """trial 사용자 — 3개 이상 생성해도 한도 예외 없음 (기존 1개 제한 해제)."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        for i in range(3):
            inst = _create(mgr, db, user, name=f"체험{i}", account_no=f"ACC{i}", is_mock=True)
            assert inst.id is not None
        count = db.query(TradingInstance).filter(TradingInstance.user_id == user.id).count()
        assert count == 3

    def test_no_license_defaults_to_trial_unlimited(self, db):
        """라이센스 레코드가 없는 사용자도 trial 취급 — 2개 이상 생성 가능."""
        mgr = InstanceManager()
        user = _make_user(db, license_type=None)
        _create(mgr, db, user, name="a", account_no="NL1", is_mock=True)
        _create(mgr, db, user, name="b", account_no="NL2", is_mock=True)  # 예외 없음

    def test_starter_limit_still_2(self, db):
        """유료 등급 제한 유지 — starter 는 3번째에서 ValueError."""
        mgr = InstanceManager()
        user = _make_user(db, "starter")
        _create(mgr, db, user, name="s1", account_no="S1", is_mock=True)
        _create(mgr, db, user, name="s2", account_no="S2", is_mock=True)
        with pytest.raises(ValueError, match="최대 인스턴스"):
            _create(mgr, db, user, name="s3", account_no="S3", is_mock=True)

    def test_paid_tier_limits_unchanged(self):
        """유료 등급 상수 변화 없음 (회귀 방지)."""
        assert get_max_instances("starter") == 2
        assert get_max_instances("pro") == 5
        for tier in ("gold", "platinum", "diamond", "vip"):
            assert get_max_instances(tier) is None


# ── 2. 무료체험 기본 mock 정책 ───────────────────────────────────────────────
class TestTrialDefaultMock:
    def test_trial_real_without_credentials_coerced_to_mock(self, db):
        """trial + is_mock=False 요청 + 키/자격증명 없음 → mock 으로 생성 (기본값)."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        inst = _create(mgr, db, user, name="실거래시도", account_no="R1", is_mock=False)
        assert inst.is_mock is True

    def test_trial_real_with_api_key_stays_real(self, db):
        """trial 이라도 이번 요청에 실계좌 API 키를 등록하면 실매매 그대로 진행."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        inst = _create(
            mgr, db, user, name="실계좌", account_no="R2",
            is_mock=False, api_key="real_api_key_1234567890",
        )
        assert inst.is_mock is False

    def test_trial_real_with_registered_exchange_credential_stays_real(self, db, monkeypatch):
        """기존 ExchangeCredential(코인 거래소 키) 등록자 — 실매매 허용."""
        # ★이 파일만 격리된 환경에서 ENCRYPTION_KEY 없이 돌면 실패했다(2026-10-07)★
        # `BrokerCredential`/`ExchangeCredential.encrypt` 는 `app.core.encryption` 의
        # AES-256-GCM 키를 쓰는데, 다른 암호화 시험(`test_encryption.py` 등)과 달리
        # 이 파일은 그 키를 세팅하지 않고 바로 암호화를 호출하고 있었다 — 레포 .env 에
        # 키가 있으면 우연히 통과하고 없으면 실패하는, 환경에 기댄 시험이었다.
        monkeypatch.setenv("ENCRYPTION_KEY", generate_encryption_key())
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        db.add(ExchangeCredential(
            user_id=user.id, exchange="coinone",
            access_key_enc=ExchangeCredential.encrypt("ak"),
            secret_key_enc=ExchangeCredential.encrypt("sk"),
            is_active=True,
        ))
        db.commit()
        inst = _create(mgr, db, user, name="코인원", account_no="R3", is_mock=False)
        assert inst.is_mock is False

    def test_trial_real_with_registered_broker_credential_stays_real(self, db, monkeypatch):
        """기존 BrokerCredential(증권사 키) 등록자 — 실매매 허용."""
        monkeypatch.setenv("ENCRYPTION_KEY", generate_encryption_key())
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        db.add(BrokerCredential(
            user_id=user.id, broker_code="korea_investment",
            encrypted_app_key=BrokerCredential.encrypt("appkey"),
            encrypted_app_secret=BrokerCredential.encrypt("appsecret"),
            trading_mode="real", is_active=True,
        ))
        db.commit()
        inst = _create(mgr, db, user, name="한투", account_no="R4", is_mock=False)
        assert inst.is_mock is False

    def test_trial_real_ocx_stays_real(self, db):
        """OCX(HTS 로그인 기반, API 키 없음) — 자격증명 보유 간주, 실매매 유지."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        inst = _create(
            mgr, db, user, name="키움OCX", account_no="R5",
            is_mock=False, connection_type="ocx",
        )
        assert inst.is_mock is False

    def test_trial_existing_real_instance_key_counts_as_credential(self, db):
        """이전에 실거래 인스턴스로 키를 등록한 사용자 — 추가 실거래 인스턴스 허용."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        _create(
            mgr, db, user, name="기존실계좌", account_no="R6",
            is_mock=False, api_key="registered_key_0987654321",
        )
        # 두 번째 요청은 키 없이 실거래 — 기존 등록 키 덕에 실매매 유지
        inst2 = _create(mgr, db, user, name="추가실거래", account_no="R7", is_mock=False)
        assert inst2.is_mock is False

    def test_trial_mock_request_stays_mock(self, db):
        """모의투자 명시 요청은 그대로 mock."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        inst = _create(mgr, db, user, name="모의", account_no="M1", is_mock=True)
        assert inst.is_mock is True

    def test_paid_tier_real_without_key_not_coerced(self, db):
        """유료(gold) 등급은 키 없이 실거래 요청해도 mock 전환 없음 (trial 전용 정책)."""
        mgr = InstanceManager()
        user = _make_user(db, "gold")
        inst = _create(mgr, db, user, name="골드실거래", account_no="G1", is_mock=False)
        assert inst.is_mock is False


# ── 3. has_real_broker_credentials 헬퍼 ─────────────────────────────────────
class TestHasRealBrokerCredentials:
    def test_no_credentials_false(self, db):
        user = _make_user(db, "trial")
        assert has_real_broker_credentials(db, user.id) is False

    def test_inactive_credential_ignored(self, db):
        """비활성(is_active=False) 자격증명은 미보유로 취급."""
        user = _make_user(db, "trial")
        db.add(ExchangeCredential(
            user_id=user.id, exchange="upbit",
            access_key_enc="a", secret_key_enc="b", is_active=False,
        ))
        db.commit()
        assert has_real_broker_credentials(db, user.id) is False

    def test_mock_instance_key_not_counted(self, db):
        """모의 인스턴스에 저장된 키는 실거래 자격증명으로 세지 않음."""
        mgr = InstanceManager()
        user = _make_user(db, "trial")
        _create(mgr, db, user, name="모의+키", account_no="MK1",
                is_mock=True, api_key="mock_key_123456789012")
        assert has_real_broker_credentials(db, user.id) is False

    def test_active_broker_credential_true(self, db):
        user = _make_user(db, "trial")
        db.add(BrokerCredential(
            user_id=user.id, broker_code="korea_investment",
            encrypted_app_key="k", trading_mode="real", is_active=True,
        ))
        db.commit()
        assert has_real_broker_credentials(db, user.id) is True
