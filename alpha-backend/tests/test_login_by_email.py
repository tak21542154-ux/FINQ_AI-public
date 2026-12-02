"""로그인 — ★이메일로도 들어올 수 있다★ (조각 ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ · 2026-10-01)

왜 이 파일이 있나
    홈페이지로 무료체험을 신청한 고객은 **아이디를 고른 적이 없다**
    (`trial.py:_generate_username` 이 `홍길동12345` 처럼 서버가 짓는다).
    고객이 직접 적어서 아는 유일한 식별자는 **제 이메일**인데, 종전 로그인은
    `User.username` 한 칸만 봐서 이메일을 넣으면 **언제나** 실패했다.

이 시험이 못 박는 것
    ⑴ 이메일로 로그인이 된다 (대소문자 무시).
    ⑵ ★이미 되던 아이디 로그인이 한 줄도 안 바뀐다★ — 아이디 조회가 **먼저**다.
    ⑶ 아이디와 이메일이 겹칠 때 **아이디가 이긴다**.
    ⑷ 틀린 비밀번호·없는 계정은 종전과 **똑같은 401** 이고, 이메일 갈래에서도
       계정 존재를 노출하지 않는다.
    ⑸ 실패 카운터·잠금이 **이메일로 들어온 회에도** 같은 계정에 쌓인다.
    ⑹ `@` 가 없는 입력은 이메일 조회를 **한 번도 안 한다**(질의 0건 추가).
"""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import User
from app.core.security import get_password_hash
from app.schemas.schemas import UserLogin
from app.services.auth_service import (
    login_user,
    resolve_login_user,
    MAX_LOGIN_ATTEMPTS,
)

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


# ── ⑴ 이메일로 찾아진다 ──────────────────────────────────────────────────────

def test_resolve_by_email(db):
    u = _mk(db, username="홍길동12345", email="hong@example.com")
    assert resolve_login_user(db, "hong@example.com").id == u.id


def test_resolve_by_email_is_case_insensitive(db):
    """★대문자로 적어 둔 메일 주소를 소문자로 치는 고객★ — 가장 흔한 실패였다."""
    u = _mk(db, username="김철수54321", email="Kim.CS@Example.COM")
    assert resolve_login_user(db, "kim.cs@example.com").id == u.id
    assert resolve_login_user(db, "KIM.CS@EXAMPLE.COM").id == u.id


def test_resolve_by_email_trims_whitespace(db):
    u = _mk(db, username="박영희99999", email="park@example.com")
    assert resolve_login_user(db, "  park@example.com  ").id == u.id


# ── ⑵⑶ 이미 되던 것이 안 바뀐다 ──────────────────────────────────────────────

def test_resolve_by_username_still_works(db):
    u = _mk(db, username="tak2154", email="tak@example.com")
    assert resolve_login_user(db, "tak2154").id == u.id


def test_username_wins_over_email(db):
    """아이디 칸에 적힌 값이 **다른 사람의 이메일과 같은 모양**이어도 아이디가 이긴다."""
    owner = _mk(db, username="shared@example.com", email="owner@example.com")
    _mk(db, username="someone_else", email="shared@example.com")
    assert resolve_login_user(db, "shared@example.com").id == owner.id


def test_unknown_identifier_returns_none(db):
    _mk(db, username="solo", email="solo@example.com")
    assert resolve_login_user(db, "nobody") is None
    assert resolve_login_user(db, "nobody@example.com") is None


def test_empty_identifier_returns_none(db):
    assert resolve_login_user(db, "") is None
    assert resolve_login_user(db, None) is None


def test_no_at_sign_does_not_query_email(db):
    """★`@` 가 없으면 질의가 한 건도 늘지 않는다★ — 종전과 완전히 같은 비용이다."""
    _mk(db, username="plainuser", email="plain@example.com")
    calls = []
    real_query = db.query

    def _counting_query(model):
        calls.append(model)
        return real_query(model)

    db.query = _counting_query
    try:
        assert resolve_login_user(db, "plainuser") is not None   # 아이디로 바로 찾음
        assert len(calls) == 1
        calls.clear()
        assert resolve_login_user(db, "nosuchuser") is None      # 못 찾아도 @ 없으면 끝
        assert len(calls) == 1
    finally:
        db.query = real_query


# ── ⑷ 로그인 끝까지 — 토큰이 나온다 / 실패는 종전과 같은 401 ────────────────

def test_login_with_email_issues_token(db):
    u = _mk(db, username="홍길동12345", email="hong2@example.com")
    token = login_user(db, UserLogin(username="hong2@example.com", password="correct_pw"))
    assert token.user_id == u.id
    # ★응답의 username 은 «서버가 지은 아이디» 그대로다★ — 고객이 이걸 보고 외운다.
    assert token.username == "홍길동12345"
    assert token.access_token


def test_login_with_email_wrong_password_is_generic_401(db):
    _mk(db, username="김철수1", email="kim1@example.com")
    with pytest.raises(HTTPException) as exc:
        login_user(db, UserLogin(username="kim1@example.com", password="WRONG"))
    assert exc.value.status_code == 401
    assert exc.value.detail == "아이디 또는 비밀번호가 올바르지 않습니다."


def test_login_with_unknown_email_is_same_401(db):
    """★없는 이메일과 «있지만 비번 틀림» 이 구분되지 않는다★ (enumeration 방지)."""
    with pytest.raises(HTTPException) as exc:
        login_user(db, UserLogin(username="ghost@example.com", password="whatever"))
    assert exc.value.status_code == 401
    assert exc.value.detail == "아이디 또는 비밀번호가 올바르지 않습니다."


def test_login_inactive_account_by_email_still_403(db):
    _mk(db, username="sleeper", email="sleeper@example.com", is_active=False)
    with pytest.raises(HTTPException) as exc:
        login_user(db, UserLogin(username="sleeper@example.com", password="correct_pw"))
    assert exc.value.status_code == 403


# ── ⑸ 실패 카운터·잠금이 같은 계정에 쌓인다 ──────────────────────────────────

def test_email_failures_increment_the_same_account(db):
    u = _mk(db, username="counter1", email="counter1@example.com")
    with pytest.raises(HTTPException):
        login_user(db, UserLogin(username="counter1@example.com", password="WRONG"))
    db.refresh(u)
    assert u.login_fail_count == 1
    # 아이디로 틀린 회와 **같은 칸**에 쌓인다 — 이메일이 우회로가 되지 않는다.
    with pytest.raises(HTTPException):
        login_user(db, UserLogin(username="counter1", password="WRONG"))
    db.refresh(u)
    assert u.login_fail_count == 2


def test_email_path_locks_account_at_max_attempts(db):
    u = _mk(db, username="locky", email="locky@example.com",
            login_fail_count=MAX_LOGIN_ATTEMPTS - 1)
    with pytest.raises(HTTPException) as exc:
        login_user(db, UserLogin(username="locky@example.com", password="WRONG"))
    assert exc.value.status_code == 429
    db.refresh(u)
    assert u.locked_until is not None
