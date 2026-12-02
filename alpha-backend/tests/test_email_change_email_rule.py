"""「이메일 변경」이 ★다른 다섯 경로와 같은 한 벌★ 로 주소를 본다 (2026-10-03 · 조각 ᵈʳᵛ-ᵉᵐᶜʰᵍʳᵘˡᵉ).

★왜 이 시험이 필요한가★ `PATCH /api/auth/me/email`(`auth.py` `change_my_email`)은
「메일이 영영 닿을 수 없는 회원」 이 제 주소를 고칠 수 있는 ★이 앱의 유일한 자리★ 다
(PC 「👤 마이페이지」 › 「이메일 변경」 — 조각 ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ ⑷ 가 grep 으로 셌다).
그런데 이메일을 쓰는 다섯 경로가 전부 `lead_spam_guard` 한 벌을 지나는데
★이 라우트 하나만★ 제 정규식을 들고 있었고 ★길이를 0번 봤다★ ::

  · 무료체험 신청      `trial.py:435`        `enforce_email`
  · 일반·앱 가입        `auth_service.py:61`  `enforce_email`
  · 소셜 로그인         `social_auth.py:432`  `email_ok`
  · 홈페이지 SSO 둘     `gnuboard_sso.py:89`  `email_ok`
  · ★이메일 변경★       `auth.py`             ★0건★ ← 이 시험이 메운다

그래서 두 가지가 벌어졌다 ::
  ⑴ ★100자 초과 → 500★ `users.email` 은 `String(100)`(`models.py:23`)인데 길이를
     안 봐서 101자 이상이 `db.commit()` 까지 갔다 — Postgres 가 터지고 고객은
     「서버 오류」만 봤다. 주소를 고치러 온 사람이 영영 못 고쳤다.
  ⑵ ★닿지 않는 주소가 계정에 박혔다★ 느슨한 정규식이 통과시킨 것들
     (`hong@gmail..com`·`hong@gmail.c`·`hong@gmail.c0m`·`hong@-gmail.com`).
     그 주소는 `password_reset._send_reset_email` 이 재설정 코드를 보내는 곳이라
     ★돌아올 길이 0개★ 가 된다.

검증 항목:
  1. 멀쩡한 주소는 ★종전 그대로★ 200 이고 저장된다 (새로 막히는 변경 0건)
  2. 한 벌이 거절하는 네 꼴은 400 이고 ★주소가 한 글자도 안 바뀐다★
  3. 100자 초과는 400 이고 ★길이 문장★ 이다 (종전: 500)
  4. 거절 문장은 ★그 한 벌의 상수 그대로★ 다 — 새 어휘를 짓지 않는다
  5. 상태코드는 ★400 그대로★ 다 (422 로 바꾸면 PC 가 읽는 모양이 달라진다)
  6. 라우트의 판정과 `lead_spam_guard.email_ok` 가 ★어긋나지 않는다★
  7. ★스팸 버킷에 세지 않는다★ — `_count_block` 은 신청서의 수다
"""
import re

import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.db.database import Base, get_db
from app.models.models import User
from app.core.security import get_password_hash
from app.api.routes.auth import router
from app.services import lead_spam_guard


# ★종전 정규식★ — 이 파일이 「종전엔 통과했다」고 적는 전제를 스스로 못 박는다.
LEGACY_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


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


def _make_user(SessionLocal, username="tester", email="user@alpha.com"):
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


def _email_of(SessionLocal, uid):
    s = SessionLocal()
    try:
        u = s.query(User).filter(User.id == uid).first()
        return u.email if u else None
    finally:
        s.close()


@pytest.fixture
def app(db_engine, SessionLocal):
    app = FastAPI()
    app.include_router(router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    yield app
    app.dependency_overrides.clear()


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def login_as(app, SessionLocal):
    """`get_current_user` 를 갈아 끼워 «그 사람으로 로그인한 상태»를 만든다."""
    def _apply(uid):
        s = SessionLocal()
        try:
            u = s.query(User).filter(User.id == uid).first()
        finally:
            s.close()
        app.dependency_overrides[get_current_user] = lambda: u
        return u
    return _apply


# ★느슨한 쪽이 통과시키던 네 꼴★ — 재서 적었다(추측 0건). 전부 한 벌이 거절한다.
UNREACHABLE = [
    "hong@gmail..com",   # 점이 연달아 — 도메인 라벨이 빈다
    "hong@gmail.c",      # TLD 1자 — 한 벌은 2자 이상만 본다
    "hong@gmail.c0m",    # TLD 에 숫자
    "hong@-gmail.com",   # 라벨이 하이픈으로 시작
]

TOO_LONG = "a" * 95 + "@gmail.com"   # 105자 — `users.email` 은 String(100)

AT_BOUNDARY = "a" * 90 + "@b.com"    # 96자 — 경계 안쪽은 통과해야 한다


class TestValidAddressStillPasses:
    """1. 멀쩡한 주소는 종전 그대로 간다 — 새로 막히는 변경이 0건이어야 한다."""

    @pytest.mark.parametrize("addr", [
        "new@alpha.com",
        "hong.gil@mail.co.kr",
        "a@b.io",
        "user+tag@alpha-system.com",
        AT_BOUNDARY,
    ])
    def test_ok(self, client, SessionLocal, login_as, addr):
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": addr})

        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "email": addr.lower()}
        assert _email_of(SessionLocal, uid) == addr.lower()

    def test_boundary_is_exactly_the_shared_number(self):
        """경계가 그 한 벌의 수와 같은 수다 — 두 번째 수를 짓지 않는다."""
        assert lead_spam_guard.EMAIL_MAX_LEN == 100
        assert len(AT_BOUNDARY) <= lead_spam_guard.EMAIL_MAX_LEN
        assert lead_spam_guard.email_ok(AT_BOUNDARY) is True


class TestUnreachableAddressIsRejected:
    """2. 한 벌이 거절하는 꼴은 400 이고 주소가 한 글자도 안 바뀐다."""

    @pytest.mark.parametrize("addr", UNREACHABLE)
    def test_rejected_with_400(self, client, SessionLocal, login_as, addr):
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": addr})

        assert r.status_code == 400, r.text
        # ★저장된 값이 0글자 바뀐다★ — 거절은 거절이어야 한다
        assert _email_of(SessionLocal, uid) == "user@alpha.com"

    @pytest.mark.parametrize("addr", UNREACHABLE)
    def test_these_used_to_pass_the_old_regex(self, addr):
        """★종전 정규식은 넷 다 통과시켰다★ — 이 시험이 없으면 되돌아간다."""
        assert LEGACY_RE.match(addr) is not None, "종전엔 통과했다는 전제가 틀렸다"
        assert lead_spam_guard.email_ok(addr) is False

    @pytest.mark.parametrize("addr", UNREACHABLE)
    def test_message_is_the_format_notice(self, client, SessionLocal, login_as, addr):
        """4. 문장은 그 한 벌의 상수 그대로다 — 새 어휘 0글자."""
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": addr})

        detail = r.json()["detail"]
        assert lead_spam_guard.EMAIL_FORMAT_NOTICE in detail
        assert lead_spam_guard.EMAIL_WHY_NOTICE in detail
        # 길이 문장은 섞이지 않는다 — 길이 때문이 아닌 회다
        assert lead_spam_guard.EMAIL_TOO_LONG_NOTICE not in detail


class TestTooLongNoLongerCrashes:
    """3. 100자 초과는 400 + 길이 문장이다 (종전엔 저장 단계에서 터져 500 이었다)."""

    def test_too_long_is_400_not_500(self, client, SessionLocal, login_as):
        uid = _make_user(SessionLocal)
        login_as(uid)
        assert len(TOO_LONG) > lead_spam_guard.EMAIL_MAX_LEN

        r = client.patch("/api/auth/me/email", json={"new_email": TOO_LONG})

        assert r.status_code == 400, r.text
        assert _email_of(SessionLocal, uid) == "user@alpha.com"

    def test_too_long_says_the_length(self, client, SessionLocal, login_as):
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": TOO_LONG})

        detail = r.json()["detail"]
        assert lead_spam_guard.EMAIL_TOO_LONG_NOTICE in detail
        assert "100" in detail
        assert lead_spam_guard.EMAIL_WHY_NOTICE in detail
        # 「형식이 틀렸다」로 뭉개지 않는다 — 형식은 맞고 길이가 문제인 회다
        assert lead_spam_guard.EMAIL_FORMAT_NOTICE not in detail

    def test_old_regex_let_it_through(self):
        """★종전 정규식은 길이를 0번 봤다★ — 그래서 DB 까지 갔다."""
        assert LEGACY_RE.match(TOO_LONG) is not None
        assert lead_spam_guard.email_ok(TOO_LONG) is False


class TestRouteAgreesWithTheSharedRule:
    """6. 라우트의 답과 `email_ok` 의 답이 어긋나지 않는다 — 한 벌이라는 뜻이다."""

    @pytest.mark.parametrize("addr", [
        "new@alpha.com", "a@b.io", AT_BOUNDARY,
        "hong@gmail..com", "hong@gmail.c", "hong@gmail.c0m", "hong@-gmail.com",
        TOO_LONG, "not-an-email", "hong@gmail", "", "   ",
    ])
    def test_no_divergence(self, client, SessionLocal, login_as, addr):
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": addr})
        shared_says_ok = lead_spam_guard.email_ok(addr.strip().lower())

        if shared_says_ok:
            assert r.status_code == 200, f"{addr!r} — 한 벌은 통과시키는데 라우트가 막았다"
        else:
            assert r.status_code == 400, f"{addr!r} — 한 벌은 막는데 라우트가 통과시켰다"

    def test_status_code_is_still_400(self, client, SessionLocal, login_as):
        """5. 422 로 바뀌지 않았다 — PC 가 읽는 모양을 안 건드린다."""
        uid = _make_user(SessionLocal)
        login_as(uid)

        r = client.patch("/api/auth/me/email", json={"new_email": "not-an-email"})

        assert r.status_code == 400
        assert isinstance(r.json()["detail"], str)   # 파이단틱 422 의 리스트가 아니다


class TestSpamBucketIsNotTouched:
    """7. 가입 게이트의 수를 오염시키지 않는다 — 이것은 신청서가 아니다."""

    def test_blocked_counts_do_not_move(self, client, SessionLocal, login_as):
        uid = _make_user(SessionLocal)
        login_as(uid)
        before = dict(lead_spam_guard.blocked_counts())

        r = client.patch("/api/auth/me/email", json={"new_email": "hong@gmail.c"})

        assert r.status_code == 400
        assert dict(lead_spam_guard.blocked_counts()) == before
