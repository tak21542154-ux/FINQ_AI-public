# -*- coding: utf-8 -*-
"""가입·이메일변경이 «대소문자만 다른 같은 주소»를 중복으로 세는가 — 조각 ᵈʳᵛ-ʳᵉᵍᵉᵐᵈᵘᵖ (2026-10-01).

★고친 결함(소스로 셌다 · 추측 0건)★ 이 저장소에서 이메일로 계정을 **찾는** 자리는
전부 대소문자를 무시한다 ::
  · 이메일 로그인 `auth_service.resolve_login_user:152` — `func.lower(User.email)`
  · 비밀번호 재설정 `auth_service.resolve_user_by_email:174` — 같은 꼴
  · 소셜 통합 `social_auth.py:446` · 홈페이지 SSO `sso.py:125` · 그누보드 ingest
  · 홈페이지 무료체험 중복거절 `trial.py:462`
그런데 **계정을 만드는·주소를 갈아 끼우는 두 자리**는 글자까지 같아야 중복으로 봤다 ::
  · `auth_service.register_user:70` — `User.email == email`.
    이 한 자리를 **`POST /api/auth/register`(일반 가입)와
    `POST /api/auth/trial-signup`(앱·PC 7일 무료체험)이 둘 다** 지난다.
  · `auth.py::change_my_email:641` — `User.email == email`.
    입력은 `.lower()` 했지만 **저장된 값은 소문자가 아니다** —
    `lead_spam_guard.enforce_email:410` 은 `value.strip()` 만 돌려준다.

★고객이 무엇을 잃었나★ `Hong@Gmail.com` 으로 이미 가입한 고객이 `hong@gmail.com`
으로 다시 가입하면 중복을 **못 보고 계정이 둘로 갈렸다**. 그 뒤 ::
  · 이메일 로그인·비밀번호 재설정은 `func.lower(...).first()` — ★`ORDER BY` 가 없다★
    Postgres 는 순서를 보장하지 않으므로 **둘 중 아무 행**이 집혔다.
  · 결제로 붙은 라이선스는 **한 행에만** 선다(`virtual_account:621` 은 username·email
    로 사람을 찾는다). 그래서 돈을 낸 고객이 다른 행으로 들어가 **그대로 만료된
    화면**을 보는 회가 생긴다 — 앞 조각들(`ddfdfb332`·`40bfe4009`)이 동명이인에서
    없앤 것과 **같은 실패**가 이메일 쪽에 남아 있었다.
  · 이메일변경 문에서는 더 나쁘다 — 남의 `Hong@Gmail.com` 과 겹치는
    `hong@gmail.com` 으로 갈아 끼울 수 있었고, 그 뒤 「비밀번호 찾기」가 둘 중
    아무 쪽으로 갔다.

★새 정책 0벌 · 새 라우트 0개 · 새 요청 필드 0개★ 「이미 사용 중인 이메일」 거절은
두 문이 **이미 하던 일**이다. 세는 눈만 나머지와 한 벌로 맞췄다 —
가입은 `resolve_user_by_email`(로그인·재설정과 같은 함수), 이메일변경은 `func.lower`.

검증 항목:
  1. 대소문자만 다른 주소로 다시 가입하면 400 이다 (종전: 계정이 둘 생겼다)
  2. 글자까지 같은 주소는 종전처럼 400 이다 (동작 불변)
  3. 앞뒤 공백만 다른 주소도 400 이다 (동작 불변 — `enforce_email` 이 `strip` 한다)
  4. ★새로 막히는 멀쩡한 가입 0건★ 다른 주소는 그대로 통과하고 계정이 선다
  5. 거절 문구가 고객에게 **다음 걸음**을 준다(로그인·비밀번호 찾기)
  6. 앱 무료체험(`register_user` 를 지나는 둘째 문)도 같은 눈으로 막힌다
  7. 이메일변경: 남의 주소와 대소문자만 다르면 409 이고 주소는 **안 바뀐다**
  8. 이메일변경: **자기 주소**의 대소문자만 바꾸는 회는 막히지 않는다
  9. 이메일변경: 아무도 안 쓰는 주소는 그대로 통과한다 (동작 불변)
"""
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.api.routes.auth import router
from app.core.security import get_password_hash
from app.db.database import Base, get_db
from app.models.models import User
from app.schemas.schemas import UserRegister
from app.services.auth_service import register_user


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
def db(SessionLocal):
    s = SessionLocal()
    try:
        yield s
    finally:
        s.close()


def _reg(db, username, email, password="pw1234!!", full_name="테스터"):
    return register_user(db, UserRegister(
        username=username, email=email, password=password, full_name=full_name,
    ))


def _count_like(db, email):
    """대소문자 무시로 같은 주소를 쓰는 행이 몇 개인가."""
    return (
        db.query(User)
        .filter(func.lower(User.email) == email.strip().lower())
        .count()
    )


# ── 문 ① 가입 (일반 + 앱 무료체험이 함께 지난다) ─────────────────────────────
class TestRegisterCountsEmailCaseInsensitively:
    def test_case_variant_is_rejected(self, db):
        """1. ★핵심★ 대소문자만 다른 주소로 다시 가입하면 400 이다."""
        _reg(db, "first", "Hong@Gmail.com")
        with pytest.raises(HTTPException) as e:
            _reg(db, "second", "hong@gmail.com")
        assert e.value.status_code == 400
        assert "이미 사용 중인 이메일" in e.value.detail
        # 계정이 둘로 갈리지 않았다
        assert _count_like(db, "hong@gmail.com") == 1

    def test_exact_duplicate_still_rejected(self, db):
        """2. 글자까지 같은 주소 — 종전 그대로 400."""
        _reg(db, "first", "hong@gmail.com")
        with pytest.raises(HTTPException) as e:
            _reg(db, "second", "hong@gmail.com")
        assert e.value.status_code == 400

    def test_whitespace_variant_still_rejected(self, db):
        """3. 앞뒤 공백만 다른 주소 — 종전 그대로 400(`enforce_email` 이 strip 한다)."""
        _reg(db, "first", "hong@gmail.com")
        with pytest.raises(HTTPException) as e:
            _reg(db, "second", "  hong@gmail.com  ")
        assert e.value.status_code == 400

    def test_mixed_case_stored_first_then_same_mixed_case(self, db):
        """1-b. 먼저 소문자로 저장된 뒤 대문자로 들어오는 반대 방향도 막힌다."""
        _reg(db, "first", "hong@gmail.com")
        with pytest.raises(HTTPException) as e:
            _reg(db, "second", "HONG@GMAIL.COM")
        assert e.value.status_code == 400

    def test_different_email_still_passes(self, db):
        """4. ★새로 막히는 멀쩡한 가입 0건★ 다른 주소는 그대로 통과한다."""
        _reg(db, "first", "Hong@Gmail.com")
        token = _reg(db, "second", "gil@gmail.com")
        assert token.user_id is not None
        assert token.access_token
        assert _count_like(db, "gil@gmail.com") == 1

    def test_local_part_difference_is_not_a_duplicate(self, db):
        """4-b. 도메인만 같은 주소는 중복이 아니다 — 부분일치로 사람을 고르지 않는다."""
        _reg(db, "first", "hong@gmail.com")
        token = _reg(db, "second", "hong2@gmail.com")
        assert token.user_id is not None

    def test_message_tells_customer_what_to_do_next(self, db):
        """5. 거절 문구가 다음 걸음을 준다 — 「막혔다」로 끝내지 않는다."""
        _reg(db, "first", "Hong@Gmail.com")
        with pytest.raises(HTTPException) as e:
            _reg(db, "second", "hong@gmail.com")
        detail = e.value.detail
        assert "로그인" in detail
        assert "비밀번호 찾기" in detail

    def test_stored_address_keeps_the_letters_the_customer_typed(self, db):
        """★저장값은 안 건드린다★ 대소문자를 «세는» 눈만 바꿨다 — 소문자로 덮어쓰지 않는다.

        (덮어쓰기는 이미 쓰던 고객의 주소를 바꾸는 일이라 이 조각의 몫이 아니다.)
        """
        _reg(db, "first", "Hong@Gmail.com")
        row = db.query(User).filter(User.username == "first").first()
        assert row.email == "Hong@Gmail.com"

    def test_username_duplicate_check_unchanged(self, db):
        """동작 불변 — 아이디 중복은 종전 그대로 먼저 걸린다(이메일보다 앞이다)."""
        _reg(db, "same", "a@gmail.com")
        with pytest.raises(HTTPException) as e:
            _reg(db, "same", "b@gmail.com")
        assert e.value.status_code == 400
        assert "아이디" in e.value.detail


# ── 문 ② 앱·PC 무료체험 (`/api/auth/trial-signup` → 같은 `register_user`) ────
class TestTrialSignupDoorCountsTheSameWay:
    def test_trial_signup_case_variant_is_rejected(self, db):
        """6. 무료체험 문도 같은 눈으로 막힌다 — 같은 함수를 지나므로 새 자리가 0개다."""
        _reg(db, "paying", "Hong@Gmail.com")
        with pytest.raises(HTTPException) as e:
            # `_trial_signup_core` 가 `register_user` 에 넘기는 것과 같은 모양
            _reg(db, "trialuser", "hong@gmail.com", full_name="홍길동")
        assert e.value.status_code == 400

    def test_server_made_dummy_address_still_passes(self, db):
        """동작 불변 — 이메일을 비운 무료체험에서 서버가 짓는 더미는 그대로 통과한다."""
        token = _reg(db, "nomail", "nomail@trial.alpha-system.local")
        assert token.user_id is not None


# ── 문 ③ 마이페이지 이메일 변경 (`PATCH /api/auth/me/email`) ─────────────────
@pytest.fixture
def app(db_engine, SessionLocal):
    application = FastAPI()
    application.include_router(router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    application.dependency_overrides[get_db] = _get_db
    yield application
    application.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


def _make_user(SessionLocal, username, email):
    s = SessionLocal()
    try:
        u = User(
            username=username,
            email=email,
            hashed_password=get_password_hash("pw1234!!"),
            full_name="테스터",
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        return u.id
    finally:
        s.close()


@pytest.fixture
def login_as(app, SessionLocal):
    def _apply(uid):
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
        finally:
            s.close()
        app.dependency_overrides[get_current_user] = lambda: u
        return u
    return _apply


def _email_of(SessionLocal, uid):
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        return u.email if u else None
    finally:
        s.close()


class TestChangeEmailCountsCaseInsensitively:
    def test_case_variant_of_someone_elses_email_is_409(self, client, SessionLocal, login_as):
        """7. ★핵심★ 남의 `Hong@Gmail.com` 과 대소문자만 다르면 409 이고 주소는 안 바뀐다."""
        _make_user(SessionLocal, "owner", "Hong@Gmail.com")
        mine = _make_user(SessionLocal, "me", "me@alpha.com")
        login_as(mine)
        r = client.patch("/api/auth/me/email", json={"new_email": "hong@gmail.com"})
        assert r.status_code == 409
        assert _email_of(SessionLocal, mine) == "me@alpha.com"

    def test_own_email_case_change_is_not_blocked(self, client, SessionLocal, login_as):
        """8. ★자기 주소★ 의 대소문자만 바꾸는 회는 막지 않는다(`User.id != user.id`)."""
        mine = _make_user(SessionLocal, "me", "Me@Alpha.com")
        login_as(mine)
        r = client.patch("/api/auth/me/email", json={"new_email": "me@alpha.com"})
        assert r.status_code == 200
        assert _email_of(SessionLocal, mine) == "me@alpha.com"

    def test_free_address_still_passes(self, client, SessionLocal, login_as):
        """9. ★새로 막히는 변경 0건★ 아무도 안 쓰는 주소는 종전처럼 통과한다."""
        _make_user(SessionLocal, "owner", "Hong@Gmail.com")
        mine = _make_user(SessionLocal, "me", "me@alpha.com")
        login_as(mine)
        r = client.patch("/api/auth/me/email", json={"new_email": "gil@gmail.com"})
        assert r.status_code == 200
        assert _email_of(SessionLocal, mine) == "gil@gmail.com"

    def test_exact_duplicate_still_409(self, client, SessionLocal, login_as):
        """동작 불변 — 글자까지 같은 남의 주소는 종전 그대로 409."""
        _make_user(SessionLocal, "owner", "hong@gmail.com")
        mine = _make_user(SessionLocal, "me", "me@alpha.com")
        login_as(mine)
        r = client.patch("/api/auth/me/email", json={"new_email": "hong@gmail.com"})
        assert r.status_code == 409

    def test_format_check_runs_before_duplicate_check(self, client, SessionLocal, login_as):
        """동작 불변 — 형식 오류는 종전 그대로 400 이다(중복 조회보다 앞이다)."""
        mine = _make_user(SessionLocal, "me", "me@alpha.com")
        login_as(mine)
        r = client.patch("/api/auth/me/email", json={"new_email": "hong.gmail.com"})
        assert r.status_code == 400
