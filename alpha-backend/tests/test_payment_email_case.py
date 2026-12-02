"""결제·라이선스 연장이 «대소문자만 다른 이메일»로 멎던 것 (조각 ᵈʳᵛ-ᵛᵃᵉᵐᶜᵃˢᵉ · 2026-10-01)

왜 이 파일이 있나
    이메일로 사람을 찾는 자리는 지금 **여덟 곳**이 대소문자를 무시한다
    (로그인 `auth_service.resolve_login_user` · 재설정 `resolve_user_by_email` ·
     소셜 통합 · 홈페이지 SSO · 그누보드 ingest·SSO · 무료체험 중복거절).
    ★그런데 «돈이 라이선스로 바뀌는» 두 자리만 `User.email == customer_id`
    글자까지 대조하고 있었다★ — `virtual_account.manual_extend`(어드민 수기 연장:
    지금 운영이 광고하는 결제 방식이다)와 `apply_settlebank_payment_to_db`
    (세틀뱅크 웹훅).

    홈페이지로 무료체험을 신청한 고객은 **아이디를 고른 적이 없다**
    (`trial.py:_generate_username` 이 `홍길동12345` 처럼 서버가 짓는다). 그래서
    입금을 확인한 운영자에게 고객이 적어 주는 것은 **제 이메일**인데,
    `Hong@Gmail.com` 으로 가입한 고객이 `hong@gmail.com` 이라고 적으면
    ★`user_not_found` — 돈은 들어왔고 라이선스는 안 나갔다★ 가 됐다.
    (`resolve_login_user` 의 docstring 이 「메일 주소를 대문자로 적어 두고 소문자로
     치는 고객이 가장 흔한 실패였다」고 이미 적어 둔 바로 그 실패다.)

이 시험이 못 박는 것
    ⑴ 수기 연장이 대소문자가 다른 이메일로도 **그 사람의** 라이선스를 연장한다.
    ⑵ ★이미 되던 아이디 연장이 한 줄도 안 바뀐다★ — 아이디 조회가 **먼저**다.
    ⑶ 아이디와 이메일이 겹치면 **아이디가 이긴다**.
    ⑷ 없는 사람은 종전과 **똑같이** `user_not_found` 다(아무나 골라 주지 않는다).
    ⑸ 세틀뱅크 웹훅도 **같은 눈**으로 센다.
    ⑹ 부분일치로 사람을 고르지 않는다 — `hong@gmail.com` 이 `hong@gmail.com.kr`
       를 열지 않는다(돈이 붙는 경로의 규율).
"""
import pytest
from datetime import datetime, timedelta, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import User, License
from app.models.payment import SettlebankPayment  # noqa: F401 — 테이블 생성용
from app.core.security import get_password_hash
from app.services.virtual_account import manual_extend, apply_settlebank_payment_to_db


@pytest.fixture(scope="module")
def db_engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db(db_engine):
    connection = db_engine.connect()
    transaction = connection.begin()
    Session = sessionmaker(bind=connection)
    session = Session()
    yield session
    session.close()
    transaction.rollback()
    connection.close()


def _mk(db, *, username, email, full_name="홍길동"):
    u = User(
        username=username,
        email=email,
        hashed_password=get_password_hash("pw"),
        full_name=full_name,
        is_active=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _lic(db, user, *, end_days=10, status="active", type_="starter"):
    now = datetime.now(timezone.utc)
    lic = License(
        user_id=user.id,
        license_key=f"KEY-{user.id}-{end_days}",
        type=type_,
        start_date=now - timedelta(days=1),
        end_date=now + timedelta(days=end_days),
        status=status,
    )
    db.add(lic)
    db.commit()
    db.refresh(lic)
    return lic


def _utc(dt):
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ═══════════════════════════════════════════════════════════════════════════
# ⑴ 수기 연장 — 대소문자가 달라도 그 사람이 열린다
# ═══════════════════════════════════════════════════════════════════════════

class TestManualExtendEmailCase:

    def test_uppercase_stored_lowercase_typed_extends(self, db):
        """저장은 `Hong@Gmail.com`, 운영자는 `hong@gmail.com` → 연장된다"""
        u = _mk(db, username="hong12345", email="Hong@Gmail.com")
        lic = _lic(db, u, end_days=10)
        before = _utc(lic.end_date)

        result = manual_extend("hong@gmail.com", "gold", days=30, db=db)

        assert result["ok"] is True, result
        assert result["username"] == "hong12345"
        db.refresh(lic)
        assert _utc(lic.end_date) == before + timedelta(days=30)

    def test_lowercase_stored_uppercase_typed_extends(self, db):
        """저장은 소문자, 운영자가 대문자로 적어도 연장된다"""
        u = _mk(db, username="kim99", email="kim@example.com")
        _lic(db, u, end_days=5)
        result = manual_extend("KIM@EXAMPLE.COM", "platinum", days=30, db=db)
        assert result["ok"] is True, result
        assert result["username"] == "kim99"

    def test_issues_license_when_none_via_email_case(self, db):
        """라이선스가 아예 없던 고객도 이메일 대소문자 무시로 **발급**된다"""
        u = _mk(db, username="new77", email="New@Corp.CO.KR")
        result = manual_extend("new@corp.co.kr", "diamond", days=30, db=db)
        assert result["ok"] is True, result
        rows = db.query(License).filter(License.user_id == u.id).all()
        assert len(rows) == 1
        assert rows[0].status == "active"

    def test_whitespace_around_email_still_finds(self, db):
        """붙여 넣을 때 딸려 오는 공백이 사람을 못 찾게 하지 않는다"""
        u = _mk(db, username="pad01", email="pad@x.com")
        _lic(db, u, end_days=3)
        result = manual_extend("  PAD@x.com  ", "gold", days=30, db=db)
        assert result["ok"] is True, result
        assert result["username"] == "pad01"

    # ── ⑵⑶ 이미 되던 길은 한 줄도 안 바뀐다 ──────────────────────────────

    def test_exact_username_unchanged(self, db):
        u = _mk(db, username="user999", email="user999@x.com")
        lic = _lic(db, u, end_days=10)
        before = _utc(lic.end_date)
        result = manual_extend("user999", "gold", days=30, db=db)
        assert result["ok"] is True
        db.refresh(lic)
        assert _utc(lic.end_date) == before + timedelta(days=30)

    def test_exact_email_unchanged(self, db):
        u = _mk(db, username="exact01", email="exact@x.com")
        _lic(db, u, end_days=10)
        result = manual_extend("exact@x.com", "gold", days=30, db=db)
        assert result["ok"] is True
        assert result["username"] == "exact01"

    def test_username_wins_over_email(self, db):
        """한 사람의 아이디가 다른 사람의 이메일과 같으면 **아이디가 이긴다**"""
        owner = _mk(db, username="clash@x.com", email="owner@x.com", full_name="아이디임자")
        other = _mk(db, username="other01", email="clash@x.com", full_name="이메일임자")
        _lic(db, owner, end_days=10)
        _lic(db, other, end_days=11)

        result = manual_extend("clash@x.com", "gold", days=30, db=db)

        assert result["ok"] is True
        assert result["username"] == "clash@x.com"

    # ── ⑷⑹ 아무나 골라 주지 않는다 ───────────────────────────────────────

    def test_unknown_still_user_not_found(self, db):
        _mk(db, username="someone", email="someone@x.com")
        result = manual_extend("ghost@nowhere.com", "gold", days=30, db=db)
        assert result["ok"] is False
        assert result["status"] == "user_not_found"

    def test_no_partial_match(self, db):
        """`hong@gmail.com` 이 `hong@gmail.com.kr` 을 열지 않는다"""
        u = _mk(db, username="longer01", email="hong@gmail.com.kr")
        result = manual_extend("hong@gmail.com", "gold", days=30, db=db)
        assert result["ok"] is False
        assert result["status"] == "user_not_found"
        assert db.query(License).filter(License.user_id == u.id).count() == 0

    def test_no_license_granted_on_not_found(self, db):
        """못 찾은 회에는 라이선스 행이 0개 늘어난다"""
        _mk(db, username="bystander", email="bystander@x.com")
        before = db.query(License).count()
        manual_extend("nobody@x.com", "gold", days=30, db=db)
        assert db.query(License).count() == before

    def test_empty_customer_id_is_not_found(self, db):
        _mk(db, username="anyone", email="anyone@x.com")
        result = manual_extend("", "gold", days=30, db=db)
        assert result["ok"] is False
        assert result["status"] == "user_not_found"


# ═══════════════════════════════════════════════════════════════════════════
# ⑸ 세틀뱅크 웹훅 — 같은 눈으로 센다
# ═══════════════════════════════════════════════════════════════════════════

class TestWebhookEmailCase:

    def test_webhook_extends_with_different_case_email(self, db):
        u = _mk(db, username="wh01", email="Wh@Gmail.com")
        lic = _lic(db, u, end_days=10)
        before = _utc(lic.end_date)

        result = apply_settlebank_payment_to_db(
            db,
            order_no="ALPHAwh@gmail.com20261001120000",
            customer_id="wh@gmail.com",
            grade="gold",
            amount=5_000_000,
            extend_days=30,
        )

        assert result["ok"] is True, result
        db.refresh(lic)
        assert _utc(lic.end_date) == before + timedelta(days=30)

    def test_webhook_unknown_still_user_not_found(self, db):
        _mk(db, username="wh02", email="wh02@x.com")
        result = apply_settlebank_payment_to_db(
            db,
            order_no="ALPHAghost20261001120001",
            customer_id="ghost@nowhere.com",
            grade="gold",
            amount=5_000_000,
            extend_days=30,
        )
        assert result["ok"] is False
        assert result["status"] == "user_not_found"

    def test_webhook_exact_username_unchanged(self, db):
        u = _mk(db, username="wh03", email="wh03@x.com")
        lic = _lic(db, u, end_days=10)
        before = _utc(lic.end_date)
        result = apply_settlebank_payment_to_db(
            db,
            order_no="ALPHAwh0320261001120002",
            customer_id="wh03",
            grade="platinum",
            amount=8_000_000,
            extend_days=30,
        )
        assert result["ok"] is True, result
        db.refresh(lic)
        assert _utc(lic.end_date) == before + timedelta(days=30)

    def test_webhook_no_partial_match(self, db):
        u = _mk(db, username="wh04", email="wh04@gmail.com.kr")
        result = apply_settlebank_payment_to_db(
            db,
            order_no="ALPHAwh0420261001120003",
            customer_id="wh04@gmail.com",
            grade="gold",
            amount=5_000_000,
            extend_days=30,
        )
        assert result["ok"] is False
        assert result["status"] == "user_not_found"
        assert db.query(License).filter(License.user_id == u.id).count() == 0
