"""AI 한도에 막힌 고객에게 «언제부터 다시 쓸 수 있는지» 말한다 (2026-09-30).

★왜 이 시험이 있나 — 소스로 셌다(추측 0건)★
  `POST /api/ai/copilot/ask` 의 429 사유는 이랬다 ::
      「AI 월 사용 한도 초과 (100/100회). 등급 업그레이드 또는 다음 달까지 대기.」
  그 문장이 고객에게 **글자 그대로** 닿는다 — 폰 `app/copilot.tsx` 가
  `apiErrorText(e, …)` 로 서버 `detail` 을 접두사만 떼고 `Alert` 에 싣는다.
  그런데 한도 창은 **달력 달이 아니라 굴러가는 30일**이다(세는 자리 둘이 모두
  `now - timedelta(days=30)`). 9월 28일에 다 쓴 고객은 10월 1일(=「다음 달」)에도
  막혀 있다 — 제품이 **틀린 날을 말했다.**

★무엇을 못 박는가★
  ⑴ 막는 판정은 **0줄 안 바뀐다**(`used >= limit` 그대로) — 한도를 풀지도 조이지도 않았다.
  ⑵ 고객이 읽는 문장에 「다음 달」이 **0글자**다.
  ⑶ 풀리는 시각이 **실제로 맞는다** — `used == limit` 이면 가장 오래된 회차 + 30일.
  ⑷ ★등급이 내려가 `used > limit` 인 회★ 는 가장 오래된 한 건으로는 안 풀린다 —
     `used - limit + 1` 번째 회차 + 30일이어야 한다.
  ⑸ ★모르면 말하지 않는다(§178)★ 셀 회차를 못 찾으면 날짜를 **지어내지 않는다.**
"""
from __future__ import annotations

import io
import pathlib
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_user
from app.models.models import User, UserActivityEvent
from app.services import ai_usage
from app.services.ai_usage import (
    AI_COPILOT_CALL_EVENT,
    AI_USAGE_WINDOW_DAYS,
    ai_limit_exceeded_detail,
    ai_limit_release_index,
)

APP_DIR = pathlib.Path(ai_usage.__file__).resolve().parents[1]
COPILOT_SRC = io.open(APP_DIR / "api" / "routes" / "ai_copilot.py", encoding="utf-8").read()


# ─────────────────── ⑴ 막는 판정을 건드리지 않았는가 ───────────────────

def test_block_decision_is_still_used_ge_limit():
    """한도를 풀지도 조이지도 않았다 — 판정 한 줄이 그대로 있어야 한다."""
    assert "if used >= limit:" in COPILOT_SRC


def test_window_is_the_shared_constant_not_a_loose_30():
    """창을 두 벌로 두면 화면의 수와 막는 수가 갈린다."""
    assert "timedelta(days=AI_USAGE_WINDOW_DAYS)" in COPILOT_SRC
    assert AI_USAGE_WINDOW_DAYS == 30


def test_detail_text_is_not_built_in_the_router():
    """문구는 `ai_usage` 한 곳에서만 고쳐져야 한다.

    ★`unknown_grade_note=` 가 붙었다(2026-10-01)★ 라우터가 문장을 **짓지는** 않고
    「등급이 권한표에 없다」는 사실만 넘긴다 — 까닭은 `ai_usage` 쪽에 적었다.
    """
    assert (
        "detail=ai_limit_exceeded_detail(used, limit, release_at,"
        " unknown_grade_note=unknown_note)"
    ) in COPILOT_SRC


# ─────────────────── ⑵⑶⑷⑸ 순수 판정 ───────────────────

class TestReleaseIndex:
    def test_exactly_at_limit_needs_the_oldest_one(self):
        assert ai_limit_release_index(100, 100) == 1

    def test_downgraded_user_needs_more_to_age_out(self):
        """`pro`(500) → `trial`(100) 로 내려간 고객: 창에 300건이 남아 있다."""
        assert ai_limit_release_index(300, 100) == 201

    def test_never_zero_or_negative(self):
        assert ai_limit_release_index(0, 0) == 1
        assert ai_limit_release_index(3, 100) == 1


class TestDetailText:
    def test_says_the_real_moment(self):
        # 2026-09-03 05:00 UTC = KST 14:00
        release = datetime(2026, 10, 3, 5, 0, tzinfo=timezone.utc)
        msg = ai_limit_exceeded_detail(100, 100, release)
        assert "2026-10-03 14:00 KST" in msg
        assert "100/100회" in msg

    def test_never_says_next_month(self):
        """★이 회차가 없앤 그 말★ — 창이 달력 달이 아니다."""
        release = datetime(2026, 10, 3, 5, 0, tzinfo=timezone.utc)
        for msg in (
            ai_limit_exceeded_detail(100, 100, release),
            ai_limit_exceeded_detail(100, 100, None),
        ):
            assert "다음 달" not in msg

    def test_says_the_window_so_the_number_is_readable(self):
        msg = ai_limit_exceeded_detail(100, 100, None)
        assert "최근 30일" in msg

    def test_unknown_moment_invents_no_date(self):
        """§178 — 셀 회차를 못 찾았으면 날짜를 말하지 않는다."""
        msg = ai_limit_exceeded_detail(100, 100, None)
        assert "부터 다시 쓸 수 있습니다" not in msg
        assert "등급을 올려" in msg

    def test_naive_timestamp_is_read_as_utc(self):
        """sqlite 는 tz 를 안 싣는다 — 그 값을 KST 로 잘못 읽으면 9시간이 어긋난다."""
        msg = ai_limit_exceeded_detail(100, 100, datetime(2026, 10, 3, 5, 0))
        assert "2026-10-03 14:00 KST" in msg

    def test_no_forbidden_compliance_words(self):
        msg = ai_limit_exceeded_detail(100, 100, datetime(2026, 10, 3, 5, 0))
        for banned in ("자동매매", "수익보장", "투자자문", "일임"):
            assert banned not in msg


# ─────────────────── 실 라우터 · 실 sqlite ───────────────────

@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    engine.dispose()


@pytest.fixture
def session(db_engine):
    Session = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    s = Session()
    yield s
    s.close()


@pytest.fixture
def user(session):
    u = User(username="limituser", email="limit@example.com", hashed_password="x")
    session.add(u)
    session.commit()
    session.refresh(u)
    return u


@pytest.fixture
def client(session, user, monkeypatch):
    from app.api.routes.ai_copilot import router

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_current_user] = lambda: user

    # 등급은 trial(ai_monthly_limit=100) 로 고정한다 — 라이선스 표를 세우지 않는다.
    import app.services.instance_manager as im
    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: "trial")
    return TestClient(app)


def _seed(session, user, *, count: int, oldest_days_ago: float) -> datetime:
    """가장 오래된 회차가 `oldest_days_ago` 일 전인 회차 `count` 건을 심는다."""
    now = datetime.now(timezone.utc)
    oldest = now - timedelta(days=oldest_days_ago)
    for i in range(count):
        session.add(UserActivityEvent(
            user_id=user.id,
            event_type=AI_COPILOT_CALL_EVENT,
            feature="copilot.ask",
            # 오래된 것부터 1분 간격 — 순서가 뒤섞이지 않게 못 박는다.
            occurred_at=oldest + timedelta(minutes=i),
        ))
    session.commit()
    return oldest


def _ask(client):
    return client.post("/api/ai/copilot/ask", json={"message": "안녕하세요"})


def test_at_limit_429_names_the_oldest_call_plus_30d(client, session, user):
    oldest = _seed(session, user, count=100, oldest_days_ago=2.0)
    r = _ask(client)
    assert r.status_code == 429, r.text
    detail = r.json()["detail"]
    assert "다음 달" not in detail
    from app.services.license_service import kst_datetime_str
    assert kst_datetime_str(oldest + timedelta(days=30)) in detail


def test_downgraded_user_gets_the_nth_oldest_not_the_first(client, session, user):
    """★가장 오래된 한 건을 말하면 그 시각에도 고객은 여전히 막혀 있다★"""
    oldest = _seed(session, user, count=150, oldest_days_ago=3.0)
    r = _ask(client)
    assert r.status_code == 429, r.text
    detail = r.json()["detail"]

    from app.services.license_service import kst_datetime_str
    nth = ai_limit_release_index(150, 100)          # 51
    right = oldest + timedelta(minutes=nth - 1) + timedelta(days=30)
    wrong = oldest + timedelta(days=30)
    assert kst_datetime_str(right) in detail
    assert kst_datetime_str(wrong) not in detail


def test_under_the_limit_is_not_blocked(client, session, user):
    """한도를 조이지 않았다 — 99회는 종전처럼 통과한다(429 가 아니다)."""
    _seed(session, user, count=99, oldest_days_ago=2.0)
    assert _ask(client).status_code != 429


def test_calls_older_than_the_window_do_not_block(client, session, user):
    """창을 벗어난 회차는 세지 않는다 — 종전 규칙 그대로다."""
    _seed(session, user, count=100, oldest_days_ago=40.0)
    assert _ask(client).status_code != 429
