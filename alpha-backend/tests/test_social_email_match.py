"""소셜 로그인이 «이미 있는 내 계정»을 찾아 주는가 (조각 `ᵈʳᵛ-ˢᶜˡᵉᵐᵃˡᶠ`).

★지어낸 문제가 아니다 — 소스로 셌다(2026-10-01 · 추측 0건)★

`_get_or_create_user` 만 `User.email == email` 로 **글자까지** 견줬다. 그런데
가입은 고객이 적은 대로 저장하고(`enforce_email` 은 공백만 턴다),
로그인·비밀번호 찾기는 `func.lower(User.email)` 로 찾는다
(`auth_service.resolve_login_user:152` · `resolve_user_by_email:174`).
즉 시스템의 나머지 전부가 `Hong@Gmail.com` 과 `hong@gmail.com` 을 **같은 계정**으로
다루는데 이 한 자리만 달랐다. `unique` 도 글자 단위라 충돌조차 안 나서,
고객은 소셜 버튼을 누를 때마다 **전략도 결제 이력도 없는 텅 빈 새 계정**에 들어갔다.

게다가 `users.email` 은 `String(100)`(모델 23행)인데 제공자가 준 주소를 길이도
형식도 안 보고 그대로 넣었다 — 넘으면 저장 단계에서 DB 가 터져 그 고객은 소셜
로그인을 **한 번도** 못 한다.

아래 시험은 **고치기 전에 실제로 깨지는지** 확인하고 적었다.
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import SocialAccount, User
from app.services import lead_spam_guard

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


def _social(db, provider="naver", provider_id="1", email=None, verified=True, name="홍길동"):
    from app.api.routes.social_auth import _get_or_create_user

    return _get_or_create_user(db, provider, provider_id, email, name, email_verified=verified)


def _existing(db, email, username="hong12345"):
    """홈페이지·앱으로 **이미 가입해 둔** 고객 — 가입 경로가 저장하는 그대로 넣는다."""
    user = User(
        username=username,
        email=email,
        hashed_password="x" * 20,
        full_name="홍길동",
        is_active=True,
        is_admin=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


class TestFindsMyExistingAccount:
    """★고객 가치★ 소셜로 들어가도 **내 계정**이 열린다 — 빈 새 계정이 아니라."""

    def test_provider_gives_lowercase_existing_is_mixed_case(self, db):
        mine = _existing(db, "Hong@Gmail.com")
        got = _social(db, email="hong@gmail.com", verified=True)
        assert got.id == mine.id
        assert db.query(User).count() == 1

    def test_provider_gives_mixed_case_existing_is_lowercase(self, db):
        mine = _existing(db, "hong@gmail.com")
        got = _social(db, email="Hong@Gmail.COM", verified=True)
        assert got.id == mine.id
        assert db.query(User).count() == 1

    def test_provider_pads_whitespace(self, db):
        mine = _existing(db, "hong@gmail.com")
        got = _social(db, email="  hong@gmail.com  ", verified=True)
        assert got.id == mine.id
        assert db.query(User).count() == 1

    def test_exact_match_still_works(self, db):
        mine = _existing(db, "hong@gmail.com")
        got = _social(db, email="hong@gmail.com", verified=True)
        assert got.id == mine.id


class TestNoAccountTakeover:
    """★잃는 것이 0건인가★ 미검증 이메일로 남의 계정에 들어가는 길은 그대로 막힌다."""

    def test_unverified_never_matches_even_with_same_letters(self, db):
        mine = _existing(db, "hong@gmail.com")
        got = _social(db, email="hong@gmail.com", verified=False)
        assert got.id != mine.id
        assert got.email == "naver_1@social.alpha"

    def test_unverified_never_matches_case_insensitively_either(self, db):
        """★소문자 대조를 넣었다고 탈취가 열리면 안 된다★ 종전에는 `==` 라서
        `Hong@Gmail.com` 이 충돌 검사를 **빠져나가** 그대로 저장됐고, 그 순간
        `func.lower` 를 쓰는 이메일 로그인·비밀번호 찾기가 **둘 중 아무거나** 집었다."""
        mine = _existing(db, "hong@gmail.com")
        got = _social(db, email="Hong@Gmail.com", verified=False)
        assert got.id != mine.id
        assert got.email == "naver_1@social.alpha"

    def test_returning_social_customer_is_matched_by_provider_id_not_email(self, db):
        first = _social(db, provider_id="42", email="hong@gmail.com", verified=True)
        again = _social(db, provider_id="42", email="hong@gmail.com", verified=True)
        assert again.id == first.id
        assert db.query(SocialAccount).count() == 1


class TestProviderEmailThatCannotBeStored:
    """★고객이 겪던 «소셜 로그인만 누르면 오류 페이지» 가 사라진다★
    `users.email` 은 `String(100)` 이다 — 넘는 주소는 저장 단계에서 DB 가 터졌다."""

    def test_too_long_falls_back_to_synthetic_address(self, db):
        long_email = "a" * 95 + "@gmail.com"  # 105자
        assert len(long_email) > lead_spam_guard.EMAIL_MAX_LEN
        got = _social(db, provider_id="7", email=long_email, verified=True)
        assert got.email == "naver_7@social.alpha"
        assert len(got.email) <= lead_spam_guard.EMAIL_MAX_LEN

    def test_malformed_provider_email_falls_back(self, db):
        got = _social(db, provider_id="8", email="hong@gmail", verified=True)
        assert got.email == "naver_8@social.alpha"

    def test_blank_provider_email_falls_back(self, db):
        got = _social(db, provider_id="9", email="   ", verified=True)
        assert got.email == "naver_9@social.alpha"

    def test_none_provider_email_falls_back(self, db):
        got = _social(db, provider_id="10", email=None, verified=True)
        assert got.email == "naver_10@social.alpha"

    def test_too_long_does_not_hijack_an_existing_account(self, db):
        """길어서 못 쓰는 주소가 **아무 계정에도 붙지 않는다**."""
        mine = _existing(db, "hong@gmail.com")
        got = _social(db, provider_id="11", email="a" * 95 + "@gmail.com", verified=True)
        assert got.id != mine.id


class TestSyntheticAddressIsItselfValid:
    """서버가 짓는 합성 주소가 우리 자신의 규칙을 통과한다 — 나중에 이 계정이
    가입·재설정 경로를 지날 때 제 손으로 만든 값에 막히지 않도록."""

    @pytest.mark.parametrize("provider", ["kakao", "naver", "google"])
    def test_synthetic_passes_email_ok(self, db, provider):
        got = _social(db, provider=provider, provider_id="123456789", email=None)
        assert lead_spam_guard.email_ok(got.email)


class TestMatchesTheRuleLoginAlreadyUses:
    """★계약★ 이 자리의 대조가 로그인·비밀번호 찾기와 **같은 기준**이어야 한다."""

    def test_login_and_social_agree_on_the_same_customer(self, db):
        from app.services.auth_service import resolve_login_user, resolve_user_by_email

        mine = _existing(db, "Hong@Gmail.com")
        assert resolve_login_user(db, "hong@gmail.com").id == mine.id
        assert resolve_user_by_email(db, "hong@gmail.com").id == mine.id
        assert _social(db, email="hong@gmail.com", verified=True).id == mine.id
