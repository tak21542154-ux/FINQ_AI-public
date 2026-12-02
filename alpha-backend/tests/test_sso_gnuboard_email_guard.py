"""홈페이지 «셋째 문»(`POST /api/sso/gnuboard-login`) 의 이메일 쓰기 칸 (조각 `ᵈʳᵛ-ᵍⁿᵇˢˢᵒᵉᵐ`).

★지어낸 문제가 아니다 — 소스로 셌다(2026-10-01 · 추측 0건)★

BACKLOG `ᵈʳᵛ-ᵍⁿᵇᵉᵐᵃˡᶠ¹` ㈏ 가 「셋째 문」으로 세어 둔 자리다. 앞 조각(`292600b40`)이
문 ①②(`gnuboard_sso.provision_or_sync_user` · `gnuboard_ingest.ingest_signup`)에서
고친 것과 **같은 결함 둘**이 이 문에 그대로 남아 있었다.

  · `sso._get_or_create_user:102` — `email = (mb_email or "").strip()` 한 줄.
    길이도 형식도 **안 봤다**. `users.email` 은 `String(100)`(`models.py:23`) 이고
    그누보드 `mb_email` 은 `varchar(255)` 다. 게다가 이 문의 `mb_email` 은 HMAC
    서명 **밖**이라(`_verify_gnuboard_signature` 는 `f"{mb_id}{timestamp}"` 만
    덮는다 — `sso.py:85`) 브라우저(`_homepage_new_files/js/alpha-sso.js:125`)가
    부르는 아무 글자나 온다. → 100자 초과면 Postgres 가 저장 단계에서 터져 그
    회원은 홈페이지 로그인 버튼을 눌러도 **서버 오류만** 봤고, `hong@gmail` 처럼
    닿지 않는 글자는 계정에 **영구히** 박혀 비밀번호 재설정·이메일 로그인이 0개였다.
  · `sso._get_or_create_user:107` — 충돌 검사가 `User.email == email` 로 **글자까지**
    견줬다. 시스템의 나머지는 `func.lower` 로 찾는다(`auth_service.resolve_login_user`
    · `resolve_user_by_email` · `social_auth` · 문 ①②). 그래서 `Hong@Gmail.com` 은
    이미 있는 `hong@gmail.com` 과 충돌로 **안 잡히고** 그대로 저장됐다 —
    그 순간부터 **이미 쓰던 사람**의 이메일 로그인·재설정이 둘 중 아무거나 집었다.

★여기서 계정을 합치지는 않는다★ 이 문의 `mb_email` 은 서명 밖이라 통합은 계정탈취를
연다. 합칠지는 사람이 정할 몫으로 BACKLOG 에 남아 있다.

아래 시험은 **고치기 전에 실제로 깨지는지** 확인하고 적었다.
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes.sso import _get_or_create_user
from app.db.database import Base
from app.models.models import User
from app.services import lead_spam_guard
from app.services.gnuboard_sso import homepage_email, synthetic_homepage_email

pytestmark = pytest.mark.real_auth

EMAIL_MAX = 100  # users.email = String(100) — models.py:23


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


def _seed(db, username, email):
    u = User(
        username=username,
        email=email,
        hashed_password="x",
        full_name="기존 고객",
        is_active=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


# ── ① 못 담는 길이 — 종전에는 저장 단계에서 터졌다 ──────────────────────────
class TestTooLong:
    def test_over_100_chars_does_not_reach_the_column(self, db):
        long_email = ("a" * 95) + "@gmail.com"  # 105자
        assert len(long_email) > EMAIL_MAX
        user, is_new = _get_or_create_user("hong", long_email, "홍길동", db)
        assert is_new is True
        assert len(user.email) <= EMAIL_MAX

    def test_over_100_chars_still_logs_in(self, db):
        """★로그인은 되게 둔다★ 홈페이지 아이디·비번이 맞는 사람이다."""
        user, _ = _get_or_create_user("hong", ("a" * 95) + "@gmail.com", "홍길동", db)
        assert user.id is not None
        assert user.username == "hong"
        assert user.is_active is True


# ── ② 닿지 않는 형식 — 계정에 영구히 박히던 글자 ────────────────────────────
class TestUnreachableFormat:
    @pytest.mark.parametrize(
        "bad", ["hong.gmail.com", "hong@gmail", "hong @gmail.com", "   ", ""]
    )
    def test_unreachable_email_is_not_stored(self, db, bad):
        user, _ = _get_or_create_user("hong", bad, "홍길동", db)
        assert user.email != bad
        assert lead_spam_guard.email_ok(user.email)

    def test_none_email_is_synthetic(self, db):
        user, _ = _get_or_create_user("hong", None, "홍길동", db)
        assert lead_spam_guard.email_ok(user.email)

    def test_good_email_is_kept_as_written(self, db):
        """★새로 막히는 «멀쩡한 주소» 0건★ — 오타 도메인도 일부러 통과시킨다."""
        user, _ = _get_or_create_user("hong", "hong@gmail.con", "홍길동", db)
        assert user.email == "hong@gmail.con"

    def test_surrounding_spaces_are_trimmed(self, db):
        user, _ = _get_or_create_user("hong", "  hong@gmail.com  ", "홍길동", db)
        assert user.email == "hong@gmail.com"


# ── ③ 충돌을 소문자 순으로 견준다 — 당하는 쪽은 «이미 쓰던 사람» 이다 ────────
class TestCaseInsensitiveCollision:
    def test_case_variant_does_not_become_a_second_account(self, db):
        _seed(db, "trialuser", "hong@gmail.com")
        user, is_new = _get_or_create_user("hongid", "Hong@Gmail.COM", "홍길동", db)
        assert is_new is True  # 계정을 합치지는 않는다(서명 밖 값이다)
        assert user.email.lower() != "hong@gmail.com"
        rows = db.query(User).filter(User.email.ilike("hong@gmail.com")).all()
        assert len(rows) == 1

    def test_existing_owner_email_lookup_stays_single(self, db):
        """이미 쓰던 사람의 이메일 로그인·재설정이 «둘 중 아무거나»를 집지 않는다."""
        from sqlalchemy import func

        owner = _seed(db, "trialuser", "Hong@Gmail.com")
        _get_or_create_user("hongid", "hong@gmail.com", "홍길동", db)
        found = (
            db.query(User).filter(func.lower(User.email) == "hong@gmail.com").all()
        )
        assert [u.id for u in found] == [owner.id]

    def test_exact_collision_still_sidesteps(self, db):
        _seed(db, "trialuser", "hong@gmail.com")
        user, _ = _get_or_create_user("hongid", "hong@gmail.com", "홍길동", db)
        assert user.email != "hong@gmail.com"
        assert lead_spam_guard.email_ok(user.email)


# ── ④ 서버가 짓는 합성 주소가 제 규칙을 통과한다 ────────────────────────────
class TestSyntheticAddress:
    @pytest.mark.parametrize(
        "mb_id", ["hong", "Hong_2", "a" * 60, "홍길동", "he@llo", "  ", "-.-"]
    )
    def test_synthetic_is_always_storable(self, mb_id):
        addr = synthetic_homepage_email(mb_id)
        assert lead_spam_guard.email_ok(addr), addr
        assert len(addr) <= EMAIL_MAX

    def test_synthetic_with_suffix_is_storable(self):
        addr = synthetic_homepage_email("a" * 60, "_1759276800")
        assert lead_spam_guard.email_ok(addr), addr
        assert len(addr) <= EMAIL_MAX

    def test_normal_mb_id_keeps_the_old_shape(self):
        """문 ①② 가 종전부터 쓰던 글자가 한 자도 안 바뀐다."""
        assert homepage_email("hong", None) == "hong@homepage.local"
        assert homepage_email("hong", "") == "hong@homepage.local"
        assert homepage_email("hong", "hong@gmail.com") == "hong@gmail.com"

    def test_collision_fallback_is_unique_per_second(self, db):
        _seed(db, "trialuser", "hong@gmail.com")
        user, _ = _get_or_create_user("hongid", "hong@gmail.com", "홍길동", db)
        assert user.email.startswith("hongid_")
        assert user.email.endswith("@homepage.local")


# ── ⑤ 이미 되던 것이 한 줄도 안 바뀐다 ──────────────────────────────────────
class TestNoRegression:
    def test_existing_username_wins_and_email_untouched(self, db):
        owner = _seed(db, "hong", "hong@gmail.com")
        user, is_new = _get_or_create_user("HONG", "someone.else@gmail.com", "홍길동", db)
        assert is_new is False
        assert user.id == owner.id
        assert user.email == "hong@gmail.com"  # 한 칸도 안 건드린다

    def test_admin_flag_is_never_set(self, db):
        user, _ = _get_or_create_user("hong", "hong@gmail.com", "홍길동", db)
        assert user.is_admin is False
