"""소셜 로그인으로 가입한 고객에게도 **계좌 행**이 생기는가 (조각 `ᵈʳᵛ-h⁴ᵐ³`).

★지어낸 문제가 아니다 — 소스로 셌다(2026-09-24 · 추측 0건)★ `_get_or_create_user`
는 `User` 와 `SocialAccount` 만 만들고 `Account` 를 한 줄도 안 만들었다. 그 고객은
`POST /api/orders` 가 `order.py:57` 의 `account.cash_balance` 에서 AttributeError
로 터지고, `/api/account/summary` 는 「N/A · 전 칸 0」 을 잰 값인 양 돌려줬다.

아래 시험은 **고치기 전에 실제로 깨지는지** 확인하고 적었다.
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import Account, SocialAccount, User
from app.services.account_provision import SEED_CASH, ensure_user_account

pytestmark = pytest.mark.real_auth


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _create(db, provider="kakao", provider_id="1", email=None, verified=True):
    from app.api.routes.social_auth import _get_or_create_user

    return _get_or_create_user(db, provider, provider_id, email, "홍길동", email_verified=verified)


class TestSocialSignupGetsAnAccount:
    def test_new_social_user_has_an_account_row(self, db):
        user = _create(db)
        account = db.query(Account).filter(Account.user_id == user.id).first()
        assert account is not None, "소셜 가입 고객에게 계좌 행이 없다"

    def test_seed_matches_id_signup(self, db):
        """아이디로 가입한 고객과 **같은 것**을 받는다 — 값을 새로 정하지 않았다."""
        user = _create(db)
        account = db.query(Account).filter(Account.user_id == user.id).first()
        assert account.cash_balance == SEED_CASH
        assert account.total_assets == SEED_CASH

    def test_account_number_is_not_the_na_placeholder(self, db):
        """`/api/account/summary` 가 계좌 없는 회에 내던 `"N/A"` 가 아니어야 한다.

        그 값을 읽는 화면은 PC·폰 통틀어 0곳이라, 나가면 고객은 지어낸 0 을 읽는다.
        """
        user = _create(db)
        account = db.query(Account).filter(Account.user_id == user.id).first()
        assert account.account_number and account.account_number != "N/A"
        assert account.account_number.isdigit()

    def test_order_route_would_not_crash_on_cash_balance(self, db):
        """`order.py:57` 이 읽는 칸이 실제로 서 있는가 — AttributeError 갈래."""
        user = _create(db)
        account = db.query(Account).filter(Account.user_id == user.id).first()
        assert account.cash_balance >= 0  # None 이면 여기서 터진다


class TestExistingSocialCustomerIsHealed:
    def test_login_again_fills_the_missing_account(self, db):
        """이미 가입해 둔 소셜 고객은 **다시 가입하지 않는다** — 로그인하는 회에 채운다."""
        user = _create(db)
        db.query(Account).filter(Account.user_id == user.id).delete()
        db.commit()
        assert db.query(Account).filter(Account.user_id == user.id).first() is None

        again = _create(db)  # 같은 provider_id → 기존 소셜 갈래
        assert again.id == user.id
        assert db.query(Account).filter(Account.user_id == user.id).first() is not None

    def test_relogin_does_not_reset_the_balance(self, db):
        """★굴린 돈을 시드로 되돌리지 않는다★ 로그인마다 불리는 자리다."""
        user = _create(db)
        account = db.query(Account).filter(Account.user_id == user.id).first()
        account.cash_balance = 12_345
        account.total_assets = 12_345
        db.commit()

        _create(db)
        account = db.query(Account).filter(Account.user_id == user.id).first()
        assert account.cash_balance == 12_345, "재로그인이 잔고를 시드로 되돌렸다"

    def test_only_one_account_row_per_user(self, db):
        user = _create(db)
        _create(db)
        _create(db)
        assert db.query(Account).filter(Account.user_id == user.id).count() == 1


class TestEnsureUserAccount:
    def test_creates_when_missing(self, db):
        user = User(username="u1", email="u1@x.kr", hashed_password="x", full_name="")
        db.add(user)
        db.flush()
        account = ensure_user_account(db, user.id)
        assert account.user_id == user.id
        assert account.cash_balance == SEED_CASH

    def test_returns_the_same_row_when_present(self, db):
        user = User(username="u2", email="u2@x.kr", hashed_password="x", full_name="")
        db.add(user)
        db.flush()
        first = ensure_user_account(db, user.id)
        db.commit()
        assert ensure_user_account(db, user.id).id == first.id

    def test_does_not_commit(self, db):
        """부르는 쪽의 트랜잭션을 가로채지 않는다 — 롤백하면 같이 사라져야 한다."""
        user = User(username="u3", email="u3@x.kr", hashed_password="x", full_name="")
        db.add(user)
        db.flush()
        ensure_user_account(db, user.id)
        db.rollback()
        assert db.query(Account).count() == 0

    def test_social_account_row_is_linked(self, db):
        user = _create(db, provider="naver", provider_id="99")
        assert db.query(SocialAccount).filter(SocialAccount.user_id == user.id).count() == 1
