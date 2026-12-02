# -*- coding: utf-8 -*-
"""텔레그램 입금 봇이 «부분일치 한 명»에게 말없이 라이선스를 붙이던 것을 잰다 (2026-10-01).

★고객이 겪던 일★ `deposit_telegram_bot._find_user` 는 정확일치가 0건이면
`full_name LIKE '%name%' OR username LIKE '%name%'` 로 다시 찾고, 그 결과가
**한 건이면 그 사람을 골랐다**. 그래서 운영자가 `/연장 홍길동 3개월` 을 보냈을 때
DB 에 「홍길동」이 없고 「홍길동성」 하나만 있으면 ::
  · 돈을 낸 「홍길동」은 라이선스가 **그대로 만료**된 채 남았다(그 사람 화면은 변화 0).
  · 돈을 안 낸 「홍길동성」이 **공짜로 연장**됐다.
  · 답장만 보고는 알 수 없었다 — 「✅ 홍길동성 반영 완료」가 돌아왔다(운영자가 적은
    이름과 다른 이름이 적혀 있었지만, 이것이 «다른 사람»이라고 말해 주지 않았다).
  · 「홍길동성」에게 라이선스가 아예 없었다면 **그 사람 것으로 새로 발급**됐다.
이것은 정확일치 동명이인은 이미 막아 두고(`len(exact) > 1` → 거부) **부분일치만
열려 있던** 빠뜨림이다.

★이 시험이 재는 것★ 「터지는가」가 아니라 ★「부분일치 앞에서 돈을 붙이는가」★ 다.
되돌리면(`allow_partial` 을 떼면) 반드시 빨강이 된다.

★조회의 편의는 그대로 둔다★ 운영자가 이름을 줄여 치는 편의(`/조회 홍길`)는
**돈이 붙지 않는 경로**이므로 0줄 변경이다 — 아래 시험이 그것도 함께 못 박는다.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import License, User
from app.services import deposit_telegram_bot as bot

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


@pytest.fixture(autouse=True)
def _no_cafe24(monkeypatch):
    """홈페이지 동기화는 네트워크다 — 껐다(키 미설정이면 스킵하지만 명시한다)."""
    monkeypatch.delenv("CAFE24_API_KEY", raising=False)


def _utc(dt):
    """SQLite 는 다시 읽을 때 tzinfo 를 떼어 놓는다 — 견주기 전에 맞춘다."""
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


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
    db.commit()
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
    db.commit()
    return lic


def _say(db, text):
    return asyncio.run(bot.handle_admin_message(db, text, chat_id="test"))


# ── ★핵심★ 돈이 붙는 경로는 부분일치로 사람을 고르지 않는다 ──────────────────

def test_partial_match_does_not_extend_the_wrong_person(db):
    """★이 결함의 꼴★ 「홍길동」을 보냈는데 DB 에는 「홍길동성」 하나뿐이다."""
    other = _mk(db, "gildongsung", "홍길동성")
    lic = _lic(db, other.id)
    before = lic.end_date

    reply = _say(db, "/연장 홍길동 3개월")

    db.expire_all()
    assert _utc(lic.end_date) == _utc(before), "부분일치로 걸린 남의 라이선스가 말없이 연장됐다"
    assert "반영 완료" not in reply, f"고르지 못했는데 반영했다고 답했다: {reply}"


def test_partial_match_reply_names_the_exact_username(db):
    """★운영자에게 탈출구가 있다★ 후보의 **아이디**를 적어 다시 청한다."""
    _mk(db, "gildongsung", "홍길동성")
    reply = _say(db, "/연장 홍길동 3개월")
    assert "gildongsung" in reply, f"후보 아이디가 답장에 없다: {reply}"
    assert "정확한 아이디로 다시 보내주세요" in reply, reply


def test_partial_match_does_not_change_grade(db):
    """등급 변경도 돈이 붙는 경로다."""
    other = _mk(db, "gildongsung", "홍길동성")
    lic = _lic(db, other.id, lic_type="gold")
    _say(db, "/등급 홍길동 다이아")
    db.expire_all()
    assert lic.type == "gold", "부분일치로 걸린 남의 등급이 바뀌었다"


def test_partial_match_does_not_set_investment(db):
    """투자금 기록도 돈이 붙는 경로다."""
    other = _mk(db, "gildongsung", "홍길동성")
    lic = _lic(db, other.id)
    lic.investment_amount = 0
    db.commit()
    _say(db, "/투자금 홍길동 1000만")
    db.expire_all()
    assert not lic.investment_amount, "부분일치로 걸린 남에게 투자금이 붙었다"


def test_partial_match_does_not_change_broker(db):
    """증권사 변경도 남의 계정을 건드리는 일이다."""
    other = _mk(db, "gildongsung", "홍길동성")
    lic = _lic(db, other.id)
    lic.broker_name = "키움증권"
    db.commit()
    _say(db, "/증권사 홍길동 미래에셋")
    db.expire_all()
    assert lic.broker_name == "키움증권", "부분일치로 걸린 남의 증권사가 바뀌었다"


def test_partial_match_issues_no_new_license(db):
    """★새 계정·새 라이선스를 지어내지도 않는다★ 후보에게 라이선스가 없던 회."""
    _mk(db, "gildongsung", "홍길동성")
    before = db.query(License).count()
    _say(db, "/연장 홍길동 3개월")
    db.expire_all()
    assert db.query(License).count() == before, "부분일치로 걸린 남에게 라이선스가 발급됐다"


def test_partial_match_in_free_sentence_is_also_guarded(db):
    """슬래시 없는 자유 문장(`홍길동 5만원`)도 같은 문이다."""
    other = _mk(db, "gildongsung", "홍길동성")
    lic = _lic(db, other.id)
    before = lic.end_date
    reply = _say(db, "홍길동 500만원 입금")
    db.expire_all()
    assert _utc(lic.end_date) == _utc(before), f"자유 문장 경로가 열려 있다: {reply}"


def test_username_partial_match_is_also_guarded(db):
    """부분일치는 실명뿐 아니라 **아이디**에도 걸린다 — 같이 막는다."""
    other = _mk(db, "hong123extra", "다른사람")
    lic = _lic(db, other.id)
    before = lic.end_date
    _say(db, "/연장 hong123 3개월")
    db.expire_all()
    assert _utc(lic.end_date) == _utc(before), "아이디 부분일치로 남의 라이선스가 연장됐다"


# ── ★고객이 잃는 것이 0건이다★ 되던 것은 그대로 된다 ────────────────────────

def test_exact_full_name_still_applies(db):
    """실명이 **정확히** 맞는 회(대부분)는 종전과 같다."""
    u = _mk(db, "gildong", "홍길동")
    lic = _lic(db, u.id)
    before = lic.end_date
    reply = _say(db, "/연장 홍길동 3개월")
    db.expire_all()
    assert _utc(lic.end_date) > _utc(before), f"되던 연장이 막혔다: {reply}"
    assert "반영 완료" in reply, reply


def test_exact_username_still_applies(db):
    """★운영자의 탈출구가 실제로 통한다★ 아이디를 적으면 그 사람 하나만 반영된다."""
    victim = _mk(db, "gildong", "홍길동")
    other = _mk(db, "gildongsung", "홍길동성")
    lv, lo = _lic(db, victim.id), _lic(db, other.id)
    end_o = lo.end_date
    before_v = lv.end_date
    _say(db, "/연장 gildong 3개월")
    db.expire_all()
    assert _utc(lv.end_date) > _utc(before_v), "아이디로 지목한 사람이 연장되지 않았다"
    assert _utc(lo.end_date) == _utc(end_o), "지목하지 않은 사람까지 연장됐다"


def test_lookup_still_allows_abbreviated_name(db):
    """★조회의 편의는 0줄 변경★ 돈이 붙지 않는 경로는 줄여 쳐도 된다."""
    u = _mk(db, "gildongsung", "홍길동성")
    _lic(db, u.id)
    reply = _say(db, "/조회 홍길")
    assert "홍길동성" in reply and "라이센스 없음" not in reply, reply


def test_lookup_partial_match_reports_the_person_not_a_refusal(db):
    """조회는 거부 문구를 내지 않는다(편의가 살아 있다는 증거)."""
    u = _mk(db, "gildongsung", "홍길동성")
    _lic(db, u.id)
    reply = _say(db, "/조회 홍길")
    assert "정확한 아이디로 다시 보내주세요" not in reply, reply


# ── 이미 있던 가드는 그대로다 ────────────────────────────────────────────────

def test_exact_same_name_still_refused(db):
    """정확일치 동명이인 거부는 종전 문구 그대로다."""
    _mk(db, "minsu01", "김민수")
    _mk(db, "minsu02", "김민수")
    reply = _say(db, "/연장 김민수 3개월")
    assert "후보가 여러 명입니다" in reply, reply
    assert "minsu01" in reply and "minsu02" in reply, reply


def test_multiple_partial_candidates_still_listed(db):
    """부분일치 후보가 여러 명인 회도 종전처럼 목록을 준다."""
    _mk(db, "gildongsung", "홍길동성")
    _mk(db, "gildongsoo", "홍길동수")
    reply = _say(db, "/연장 홍길동 3개월")
    assert "후보가 여러 명입니다" in reply, reply


def test_no_candidate_at_all_still_says_not_found(db):
    """아무도 없으면 종전 문구다."""
    _mk(db, "someone", "김철수")
    reply = _say(db, "/연장 홍길동 3개월")
    assert "찾지 못했습니다" in reply, reply


def test_find_user_partial_gate_is_source_pinned(db):
    """★이 가드가 소스에 남아 있음을 못 박는다★ 떼면 이 시험이 빨강이 된다."""
    import inspect

    src = inspect.getsource(bot._find_user)
    assert "allow_partial" in src, "부분일치 게이트가 사라졌다"
    call = inspect.getsource(bot.handle_admin_message)
    assert "allow_partial" in call, "호출부가 게이트를 쓰지 않는다"
