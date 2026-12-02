"""이메일로 사람을 고르는 «순서»가 문 마다 달랐다 (조각 ᵈʳᵛ-ᵉᵐʳˢˡᵛᵒʳᵈ · 2026-10-01)

왜 이 파일이 있나
    앞 조각들(`a27737e0c`·`2f9851ac1`)이 **새로 갈라지는 계정**은 막았다. 그러나
    ★이미 갈라져 있는 계정★ — `Hong@Example.com`(원래 계정 · 결제·라이선스가 붙어
    있다)과 `hong@example.com`(나중에 선 빈 계정) — 앞에서는 문 마다 **다른 행**을
    집었다.
      · 비밀번호 재설정(`resolve_user_by_email`)은 ★적힌 그대로 먼저★ 찾는다.
      · 로그인·소셜·홈페이지 SSO 는 ★곧장 소문자 대조★ 라 `ORDER BY` 없이
        아무 행이나 집었다.
    그래서 고객이 `hong@example.com` 으로 **비밀번호를 재설정하면 빈 계정의**
    비밀번호가 바뀌고, 같은 주소로 **로그인하면 원래 계정**을 열려다 막혔다 —
    「방금 바꿨는데 안 들어가진다」.

이 시험이 못 박는 것
    ⑴ 이메일 한 줄로 사람을 고르는 문은 **모두 같은 행**을 집는다.
    ⑵ 갈라진 행이 **없을 때**(대다수) 종전 결과가 한 줄도 안 바뀐다.
    ⑶ 대조는 ★적힌 그대로 먼저, 없으면 소문자★ — 재설정이 이미 쓰던 순서다.
    ⑷ 소문자 갈래도 `ORDER BY id` 라 **가장 오래된(원래) 계정**이 이긴다.
       계정을 합치지는 **않는다** — 합치는 것은 사람이 정할 몫이다.
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import User
from app.core.security import get_password_hash
from app.services.auth_service import resolve_login_user, resolve_user_by_email

SQLALCHEMY_TEST_URL = "sqlite://"


@pytest.fixture(scope="module")
def db_engine():
    engine = create_engine(SQLALCHEMY_TEST_URL, connect_args={"check_same_thread": False})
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


def _mk(db, *, username, email, password="correct_pw", **kw):
    fields = dict(
        username=username,
        email=email,
        hashed_password=get_password_hash(password),
        full_name="홍길동",
        is_active=True,
        login_fail_count=0,
        token_version=0,
    )
    fields.update(kw)
    u = User(**fields)
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _split(db):
    """이미 갈라진 두 행 — 원래 계정이 먼저 섰다."""
    original = _mk(db, username="홍길동12345", email="Hong@Example.com")
    dup = _mk(db, username="홍길동99999", email="hong@example.com")
    assert original.id < dup.id
    return original, dup


# ── ⑴ 문 마다 같은 행을 집는다 ───────────────────────────────────────────────

@pytest.mark.parametrize("typed", ["hong@example.com", "Hong@Example.com", "HONG@EXAMPLE.COM"])
def test_login_and_reset_pick_the_same_row(db, typed):
    _split(db)
    by_login = resolve_login_user(db, typed)
    by_reset = resolve_user_by_email(db, typed)
    assert by_login is not None and by_reset is not None
    assert by_login.id == by_reset.id, (
        f"'{typed}' 로 로그인은 {by_login.username}, 재설정은 {by_reset.username} 을 집었다"
    )


def test_exact_spelling_wins_over_the_other_row(db):
    """적힌 그대로가 있으면 그 행이다 — 재설정이 이미 쓰던 순서."""
    _original, dup = _split(db)
    assert resolve_login_user(db, "hong@example.com").id == dup.id


def test_case_fallback_picks_the_oldest_row(db):
    """적힌 그대로가 없으면 ★가장 오래된 행★ — 아무 행이 아니다."""
    original, _dup = _split(db)
    assert resolve_login_user(db, "HONG@EXAMPLE.COM").id == original.id
    assert resolve_user_by_email(db, "HONG@EXAMPLE.COM").id == original.id


# ── ⑵ 갈라진 행이 없으면 종전 그대로 ────────────────────────────────────────

@pytest.mark.parametrize("typed", ["hong@example.com", "Hong@Example.com", "HONG@EXAMPLE.COM"])
def test_single_row_unchanged(db, typed):
    u = _mk(db, username="홍길동12345", email="Hong@Example.com")
    assert resolve_login_user(db, typed).id == u.id
    assert resolve_user_by_email(db, typed).id == u.id


def test_username_still_wins_and_no_email_lookup_without_at(db):
    """아이디 조회가 먼저다 · `@` 없는 입력은 이메일을 안 본다 — 0줄 변경."""
    u = _mk(db, username="홍길동12345", email="Hong@Example.com")
    assert resolve_login_user(db, "홍길동12345").id == u.id
    assert resolve_login_user(db, "없는아이디") is None


def test_unknown_email_is_none(db):
    _split(db)
    assert resolve_login_user(db, "nobody@example.com") is None
    assert resolve_user_by_email(db, "nobody@example.com") is None
