# -*- coding: utf-8 -*-
"""동명이인이 있으면 결제 등록이 «아무 한 명»의 라이선스를 연장하던 것을 잰다 (2026-10-01).

★고객이 겪던 일★ `/api/admin/payment/register`(가계부봇·어드민 공통 경로)는 회원을
`db.query(User).filter(User.full_name == name).first()` 로 찾았다. `.first()` 는
**ORDER BY 가 없어** 순서 없이 아무 한 행을 집는다. 그래서 「김민수」처럼 흔한 이름이
DB 에 둘 이상 있는 회에는 ::
  · 돈을 낸 고객은 라이선스가 **그대로 만료**된 채 남았다(그 사람 화면은 아무 변화 없음).
  · 돈을 안 낸 동명이인이 **공짜로 열렸다**.
  · 어느 쪽도 응답만 보고는 알 수 없었다 — `ok=true` 와 남의 `username` 이 돌아왔다.

★이 시험이 재는 것★ 「터지는가」가 아니라 ★「동명이인 앞에서 한 명을 골라 버리는가」★ 다.
되돌리면(`_resolve_user` → `.first()`) 반드시 빨강이 된다.

★새 정책이 0벌이다★ 「실명 또는 아이디로 찾고, 여러 명이면 정확한 아이디를 청한다」는
**같은 운영자가 쓰는** 텔레그램 입금 경로(`deposit_telegram_bot._find_user` ·
그 호출부 `:447`)가 이미 쓰는 표현이다. 이 시험이 두 문을 함께 읽어 견준다.
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes.admin_payment import (
    PaymentRegisterRequest,
    _CANDIDATE_SHOW_MAX,
    _resolve_user,
    register_payment,
)
from app.db.database import Base
from app.models.models import License, User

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


def _utc(dt):
    """SQLite 는 다시 읽을 때 tzinfo 를 떼어 놓는다 — 견주기 전에 맞춘다."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _mk(db, username, full_name):
    u = User(
        username=username,
        email=f"{username}@x.local",
        full_name=full_name,
        hashed_password="x",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.flush()
    return u


def _lic(db, user_id, lic_type="gold", days=30):
    lic = License(
        user_id=user_id,
        license_key=f"ALPHA-TEST-{user_id:04d}-0000",
        type=lic_type,
        start_date=datetime.now(timezone.utc),
        end_date=datetime.now(timezone.utc) + timedelta(days=days),
        status="active",
    )
    db.add(lic)
    db.flush()
    return lic


def _admin(db):
    return _mk(db, "admin", "관리자")


def _run(db, **kw):
    kw.setdefault("amount", 500)
    kw.setdefault("months", 12)
    return register_payment(PaymentRegisterRequest(**kw), admin=_admin(db), db=db)


# ── ★핵심★ 동명이인 앞에서 고르지 않는다 ─────────────────────────────────────

def test_same_name_is_refused_not_silently_picked(db):
    """★이 결함의 꼴★ 「김민수」가 둘이면 아무에게도 붙이지 않는다."""
    a = _mk(db, "minsu01", "김민수")
    b = _mk(db, "minsu02", "김민수")
    la, lb = _lic(db, a.id), _lic(db, b.id)
    end_a, end_b = la.end_date, lb.end_date

    with pytest.raises(HTTPException) as e:
        _run(db, name="김민수")
    assert e.value.status_code == 409

    db.expire_all()
    assert _utc(la.end_date) == _utc(end_a), "동명이인 A 의 라이선스가 말없이 연장됐다"
    assert _utc(lb.end_date) == _utc(end_b), "동명이인 B 의 라이선스가 말없이 연장됐다"


def test_same_name_creates_no_third_account(db):
    """고르지 못한 회에 **새 계정을 지어내지도** 않는다."""
    _mk(db, "minsu01", "김민수")
    _mk(db, "minsu02", "김민수")
    before = db.query(User).count()
    with pytest.raises(HTTPException):
        _run(db, name="김민수")
    assert db.query(User).count() == before + 1, "admin 한 명 말고 계정이 더 생겼다"


def test_refusal_names_the_candidates_by_username(db):
    """★운영자가 빠져나올 길을 응답이 알려 준다★ — 아이디가 적혀 있어야 한다."""
    _mk(db, "minsu01", "김민수")
    _mk(db, "minsu02", "김민수")
    with pytest.raises(HTTPException) as e:
        _run(db, name="김민수")
    detail = str(e.value.detail)
    assert "minsu01" in detail and "minsu02" in detail
    assert "아이디" in detail


def test_refusal_does_not_overcount_candidates(db):
    """§178 — 보여 준 수보다 후보가 많으면 «N명 이상» 으로 적는다(지어낸 숫자 0개)."""
    for i in range(_CANDIDATE_SHOW_MAX + 3):
        _mk(db, f"minsu{i:02d}", "김민수")
    with pytest.raises(HTTPException) as e:
        _run(db, name="김민수")
    detail = str(e.value.detail)
    assert f"{_CANDIDATE_SHOW_MAX}명 이상" in detail
    assert detail.count("(아이디 ") == _CANDIDATE_SHOW_MAX


# ── 운영자의 탈출구 — 아이디로 다시 보내면 그 사람에게 붙는다 ────────────────

def test_exact_username_resolves_among_same_names(db):
    """★이 조각의 값★ 정확한 아이디를 적으면 **그 사람**의 라이선스가 연장된다."""
    a = _mk(db, "minsu01", "김민수")
    b = _mk(db, "minsu02", "김민수")
    la, lb = _lic(db, a.id), _lic(db, b.id)
    end_b = lb.end_date

    resp = _run(db, name="minsu01")
    assert resp.ok and resp.user_id == a.id and resp.new_user_created is False
    db.expire_all()
    assert _utc(la.end_date) > _utc(end_b), "아이디로 지목한 사람의 라이선스가 연장되지 않았다"
    assert _utc(lb.end_date) == _utc(end_b), "지목하지 않은 동명이인이 함께 연장됐다"


# ── ★고객이 잃는 것이 0건이다 — 세고 나서 적는다★ ───────────────────────────

def test_single_match_by_full_name_is_unchanged(db):
    """종전처럼 이름 하나만 맞으면 그대로 연장된다(새로 막히는 결제 0건)."""
    u = _mk(db, "hong01", "홍길동")
    lic = _lic(db, u.id)
    before = lic.end_date
    resp = _run(db, name="홍길동")
    assert resp.ok and resp.user_id == u.id and resp.new_user_created is False
    db.expire_all()
    assert _utc(lic.end_date) > _utc(before)


def test_unknown_name_still_creates_the_member(db):
    """종전처럼 처음 보는 이름이면 회원을 만들어 준다(가계부봇의 주 경로다)."""
    resp = _run(db, name="신규고객")
    assert resp.ok and resp.new_user_created is True
    created = db.query(User).filter(User.id == resp.user_id).first()
    assert created is not None and created.full_name == "신규고객"


def test_same_full_name_and_other_username_is_ambiguous(db):
    """한 사람의 실명이 다른 사람의 아이디와 겹치는 회도 «여러 명» 이다."""
    _mk(db, "kim", "김민수")
    _mk(db, "김민수", "이지은")
    with pytest.raises(HTTPException) as e:
        _run(db, name="김민수")
    assert e.value.status_code == 409


def test_blank_name_still_400(db):
    with pytest.raises(HTTPException) as e:
        _run(db, name="   ")
    assert e.value.status_code == 400


# ── 해석기 자체 — 부분일치로 사람을 고르지 않는다 ────────────────────────────

def test_resolver_does_not_match_by_substring(db):
    """★돈이 붙는 경로다★ 「홍길동」이 「홍길동성」에 걸리면 안 된다."""
    _mk(db, "hong01", "홍길동성")
    user, candidates = _resolve_user(db, "홍길동")
    assert user is None and candidates == []


def test_resolver_returns_the_one_match(db):
    u = _mk(db, "hong01", "홍길동")
    user, candidates = _resolve_user(db, "홍길동")
    assert user is not None and user.id == u.id and len(candidates) == 1


# ── 두 문이 같은 말을 쓰는가 (계약) ──────────────────────────────────────────

def test_telegram_door_already_refuses_on_ambiguity():
    """★새 정책이 아님을 소스로 못 박는다★ 텔레그램 입금 경로는 이미 이렇게 한다.

    이 시험이 빨강이 되면 「같은 표현을 쓴다」는 근거가 사라진 것이니,
    `admin_payment` 쪽 문구도 함께 다시 읽어야 한다.
    """
    import inspect

    from app.services import deposit_telegram_bot as bot

    src = inspect.getsource(bot)
    assert "후보가 여러 명입니다. 정확한 아이디로 다시 보내주세요" in src
    find_src = inspect.getsource(bot._find_user)
    assert "len(exact) > 1" in find_src and "return None, exact" in find_src
