"""홈페이지(그누보드) 경로가 «이미 있는 내 계정»을 찾아 주는가 (조각 `ᵈʳᵛ-ᵍⁿᵇᵉᵐᵃˡᶠ`).

★지어낸 문제가 아니다 — 소스로 셌다(2026-10-01 · 추측 0건)★

조각 `7be9c5160` 이 **소셜 로그인** 한 문에서 고친 것과 **같은 결함**이
홈페이지(그누보드) 문 둘에 그대로 남아 있었다. 카페24 홈페이지는 주 유입 경로다.

  · `gnuboard_sso.provision_or_sync_user:82` — 로그인 실패 시 도는 SSO 폴백.
    `User.email == email` 로 **글자까지** 견줬다. 바로 여섯 줄 아래 탈취 가드는
    `local_email != email.lower()` 로 **대소문자를 이미 무시한다** — 한 함수 안에서
    대조 기준이 둘이었다.
  · `gnuboard_ingest.ingest_signup:54` — 홈페이지 가입 훅. 같은 `==` 다.

시스템의 나머지 전부는 `Hong@Gmail.com` 과 `hong@gmail.com` 을 **같은 계정**으로
다룬다(`auth_service.resolve_login_user:152` · `resolve_user_by_email:174` ·
`social_auth._get_or_create_user`). `unique` 는 글자 단위라 충돌조차 안 나서
**텅 빈 새 계정**이 하나 더 생겼고, 그 뒤로는 `func.lower` 로 찾는 이메일
로그인·비밀번호 재설정이 **둘 중 아무거나** 집었다.

게다가 `users.email` 은 `String(100)`(모델 23행)인데 그누보드 `mb_email` 은
`varchar(255)` 다 — 길이도 형식도 안 보고 그대로 넣었으므로, 넘는 주소를 가진
홈페이지 회원은 저장 단계에서 DB 가 터져 **한 번도** 로그인하지 못했다.

아래 시험은 **고치기 전에 실제로 깨지는지** 확인하고 적었다.
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import User
from app.services import lead_spam_guard
from app.services.gnuboard_sso import provision_or_sync_user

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


def _seed(db, username, email, **kw):
    """홈페이지 무료체험으로 이미 만들어져 있는 계정 — 아이디는 서버가 지었다."""
    u = User(
        username=username,
        email=email,
        full_name=kw.pop("full_name", "홍길동"),
        hashed_password="x",
        is_active=True,
        is_admin=kw.pop("is_admin", False),
        **kw,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _member(mb_id="hongkil", email="hong@gmail.com", name="홍길동"):
    return {"mb_id": mb_id, "email": email, "name": name}


# ── ① SSO 폴백이 대소문자 때문에 빈 새 계정을 열었다 ─────────────────────────

def test_sso_finds_my_account_when_case_differs(db):
    """★이것이 오늘 이미 벌어지는 일이다★ 무료체험 때 `Hong@Gmail.com` 으로 적었고
    그누보드는 `hong@gmail.com` 을 준다 — 같은 사람, 같은 주소다."""
    mine = _seed(db, "홍길동12345", "Hong@Gmail.com")
    got = provision_or_sync_user(db, _member(email="hong@gmail.com"), "pw")
    assert got is not None
    assert got.id == mine.id, "내 계정이 아니라 다른 계정이 열렸다"


def test_sso_does_not_create_a_second_empty_account(db):
    _seed(db, "홍길동12345", "Hong@Gmail.com")
    provision_or_sync_user(db, _member(email="hong@gmail.com"), "pw")
    assert db.query(User).count() == 1, "같은 사람에게 계정이 둘 생겼다"


def test_sso_case_differs_password_is_synced_to_my_account(db):
    """찾았으면 홈페이지 비번이 **내 계정**에 동기돼야 한다 — 빈 계정이 아니라."""
    mine = _seed(db, "홍길동12345", "Hong@Gmail.com")
    got = provision_or_sync_user(db, _member(email="hong@gmail.com"), "pw")
    assert got.id == mine.id
    assert got.hashed_password != "x"


def test_sso_uppercase_homepage_email_matches_lowercase_account(db):
    """반대 방향도 같다 — 그누보드가 대문자로 줄 수도 있다."""
    mine = _seed(db, "홍길동12345", "hong@gmail.com")
    got = provision_or_sync_user(db, _member(email="Hong@Gmail.COM"), "pw")
    assert got is not None and got.id == mine.id


# ── ② 100자를 넘는 홈페이지 이메일은 한 번도 로그인되지 않았다 ───────────────

def test_sso_over_100_char_email_still_logs_in(db):
    """그누보드 `mb_email` 은 `varchar(255)` 다. `users.email` 은 `String(100)` —
    그대로 넣으면 저장 단계에서 DB 가 터져 이 회원은 **한 번도** 못 들어온다."""
    long_email = ("a" * 95) + "@example.com"  # 107자 · 형식은 멀쩡하다
    assert len(long_email) > EMAIL_MAX
    got = provision_or_sync_user(db, _member(email=long_email), "pw")
    assert got is not None, "긴 주소를 가진 홈페이지 회원이 로그인조차 못 했다"
    assert len(got.email) <= EMAIL_MAX


def test_sso_malformed_homepage_email_still_logs_in(db):
    """`hong@gmail`(도메인 덜 침) 처럼 닿지 않는 주소도 계정에 박지 않는다 —
    로그인은 되게 두고 합성 주소로 보낸다(소셜 경로와 같은 방식)."""
    got = provision_or_sync_user(db, _member(email="hong@gmail"), "pw")
    assert got is not None
    assert got.email == "hongkil@homepage.local"


def test_sso_synthetic_address_passes_its_own_rule(db):
    """서버가 짓는 주소가 제 규칙을 통과해야 한다 — 통과 못 하면 나중에 이 고객이
    프로필에서 이메일을 고치려 할 때 제 주소에 걸려 막힌다."""
    assert lead_spam_guard.email_ok("hongkil@homepage.local")


# ── ③ 종전에 되던 것이 한 줄도 안 바뀐다 ───────────────────────────────────

def test_sso_exact_email_match_still_wins(db):
    mine = _seed(db, "홍길동12345", "hong@gmail.com")
    got = provision_or_sync_user(db, _member(email="hong@gmail.com"), "pw")
    assert got.id == mine.id


def test_sso_username_match_is_tried_first(db):
    """아이디 조회가 먼저다 — 종전과 같은 값으로."""
    mine = _seed(db, "hongkil", "hong@gmail.com")
    got = provision_or_sync_user(db, _member(mb_id="hongkil", email="hong@gmail.com"), "pw")
    assert got.id == mine.id


def test_sso_never_touches_admin_account(db):
    _seed(db, "hongkil", "admin@krai.co.kr", is_admin=True)
    assert provision_or_sync_user(db, _member(mb_id="hongkil", email="admin@krai.co.kr"), "pw") is None


def test_sso_username_collision_with_other_email_still_rejected(db):
    """★탈취 가드가 열리지 않는다★ 같은 아이디인데 이메일이 다른 로컬 계정은
    홈페이지 회원이 비번을 덮어쓸 수 없다."""
    _seed(db, "hongkil", "someone.else@example.com")
    assert provision_or_sync_user(db, _member(mb_id="hongkil", email="hong@gmail.com"), "pw") is None


def test_sso_new_member_is_provisioned(db):
    got = provision_or_sync_user(db, _member(), "pw")
    assert got is not None
    assert got.username == "hongkil"
    assert got.email == "hong@gmail.com"


def test_sso_empty_email_uses_homepage_local(db):
    got = provision_or_sync_user(db, _member(email=""), "pw")
    assert got is not None and got.email == "hongkil@homepage.local"


def test_sso_whitespace_only_email_uses_homepage_local(db):
    got = provision_or_sync_user(db, _member(email="   "), "pw")
    assert got is not None and got.email == "hongkil@homepage.local"


def test_sso_padded_email_is_trimmed_and_matched(db):
    mine = _seed(db, "홍길동12345", "hong@gmail.com")
    got = provision_or_sync_user(db, _member(email="  hong@gmail.com  "), "pw")
    assert got.id == mine.id


def test_sso_no_mb_id_is_refused(db):
    assert provision_or_sync_user(db, _member(mb_id=""), "pw") is None


# ── ④ 홈페이지 가입 훅(ingest)도 같은 `==` 였다 ─────────────────────────────
#
# 이 문은 **먼저** 도는 쪽이다 — 홈페이지에서 가입하는 순간 서버-투-서버로 호출돼
# 백엔드 User 를 upsert 하고 CRM lifecycle 을 갱신한다. 여기서 계정이 갈리면
# 그 뒤의 무료체험·결제·상담 기록이 **다른 계정**에 붙는다.

def _ingest(db, monkeypatch, mb_id="hongkil", email="hong@gmail.com", name="홍길동"):
    import app.services.telegram_alert as tg
    from app.api.routes.gnuboard_ingest import SignupIn, ingest_signup

    monkeypatch.setattr(tg, "send_telegram_alert", lambda msg: True)
    return ingest_signup(
        body=SignupIn(mb_id=mb_id, email=email, full_name=name),
        db=db,
        _=None,
    )


def test_ingest_finds_my_account_when_case_differs(db, monkeypatch):
    mine = _seed(db, "홍길동12345", "Hong@Gmail.com")
    res = _ingest(db, monkeypatch, email="hong@gmail.com")
    assert res["user_id"] == mine.id, "홈페이지 가입이 내 계정이 아닌 새 계정을 열었다"
    assert res["created"] is False


def test_ingest_does_not_create_a_second_account(db, monkeypatch):
    _seed(db, "홍길동12345", "Hong@Gmail.com")
    _ingest(db, monkeypatch, email="hong@gmail.com")
    assert db.query(User).count() == 1, "같은 사람에게 계정이 둘 생겼다"


def test_ingest_over_100_char_email_does_not_break_signup(db, monkeypatch):
    """넘는 주소를 그대로 넣으면 저장 단계에서 DB 가 터져 이 회원은 CRM 에
    **아예 안 보인다**(홈페이지 가입은 이미 끝났는데 우리 쪽만 모른다)."""
    long_email = ("a" * 95) + "@example.com"
    res = _ingest(db, monkeypatch, email=long_email)
    user = db.query(User).filter(User.id == res["user_id"]).first()
    assert user is not None
    assert len(user.email) <= EMAIL_MAX


def test_ingest_malformed_email_falls_back_to_homepage_local(db, monkeypatch):
    res = _ingest(db, monkeypatch, email="hong@gmail")
    user = db.query(User).filter(User.id == res["user_id"]).first()
    assert user.email == "hongkil@homepage.local"


def test_ingest_then_sso_login_lands_on_the_same_account(db, monkeypatch):
    """★두 문이 한 계정을 가리켜야 한다★ 홈페이지에서 가입하고(ingest) 곧바로
    프로그램에서 홈페이지 아이디·비번으로 들어오는 것이 가장 흔한 흐름이다."""
    res = _ingest(db, monkeypatch, email="Hong@Gmail.com")
    got = provision_or_sync_user(db, _member(email="hong@gmail.com"), "pw")
    assert got is not None and got.id == res["user_id"]
    assert db.query(User).count() == 1


def test_ingest_exact_email_match_still_wins(db, monkeypatch):
    mine = _seed(db, "홍길동12345", "hong@gmail.com")
    res = _ingest(db, monkeypatch, email="hong@gmail.com")
    assert res["user_id"] == mine.id and res["created"] is False


def test_ingest_new_member_is_created(db, monkeypatch):
    res = _ingest(db, monkeypatch)
    assert res["created"] is True
    user = db.query(User).filter(User.id == res["user_id"]).first()
    assert user.username == "hongkil" and user.email == "hong@gmail.com"
