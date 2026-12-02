"""`record_audit` — 예약매매·인스턴스 조작이 «본인 타임라인» 에 남는지.

Why(2026-09-19): 다섯 호출부(`routes/scheduled_strategy.py` 넷 ·
`routes/instances.py` 하나)가 **없는 이름**을 import 하고 있었고 바로 아래
`except Exception: pass` 가 그 ImportError 를 삼켰다 — 고객이 예약매매를
일시정지/재개/조건변경/거래소변경 해도 `/api/audit/my-timeline` 에 한 줄도
남지 않았다. 그 다섯 자리가 다시 죽으면 이 시험이 막는다.
"""
import os
import sys
import uuid

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User, UserActivityEvent  # noqa: E402
from app.services.audit_service import (  # noqa: E402
    _event_subtitle,
    _event_title,
    get_user_timeline,
    record_audit,
)


@pytest.fixture
def db_user():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"ra_{suffix}",
        email=f"ra_{suffix}@test.com",
        hashed_password="x",
        full_name=f"RecordAudit {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


# ─── 남는가 ──────────────────────────────────────────────────────


def test_pause_lands_in_timeline(db_user):
    db, u = db_user
    record_audit(
        db,
        user_id=u.id,
        action="STRATEGY_PAUSE",
        instance_id=42,
        meta={"strategy_id": 7, "symbol": "005930", "asset_class": "stock", "from": "active"},
    )
    items = get_user_timeline(user_id=u.id, days=1)
    assert len(items) == 1
    it = items[0]
    assert it["type"] == "STRATEGY_PAUSE"
    assert it["instance_id"] == 42
    assert it["asset_class"] == "stock"
    assert "전략 일시정지" in it["title"]


def test_instance_id_comes_from_argument_not_only_meta(db_user):
    """호출부는 `instance_id=` 로만 넘긴다 — 그 값이 meta 에 들어가야 필터가 먹는다."""
    db, u = db_user
    record_audit(db, user_id=u.id, action="STRATEGY_RESUME", instance_id=99,
                 meta={"strategy_id": 1, "symbol": "BTC/KRW", "asset_class": "crypto"})
    assert len(get_user_timeline(user_id=u.id, days=1, instance_id=99)) == 1
    assert get_user_timeline(user_id=u.id, days=1, instance_id=1) == []


def test_asset_class_filter_works(db_user):
    db, u = db_user
    record_audit(db, user_id=u.id, action="STRATEGY_VENUE_RETARGET", instance_id=3,
                 meta={"strategy_id": 2, "symbol": "005930", "asset_class": "stock",
                       "from_venue": "auto", "to_venue": "nxt"})
    assert len(get_user_timeline(user_id=u.id, days=1, asset_class="stock")) == 1
    assert get_user_timeline(user_id=u.id, days=1, asset_class="crypto") == []


def test_symbol_becomes_feature_so_title_shows_it(db_user):
    db, u = db_user
    record_audit(db, user_id=u.id, action="STRATEGY_PAUSE", instance_id=1,
                 meta={"strategy_id": 1, "symbol": "005930", "asset_class": "stock"})
    it = get_user_timeline(user_id=u.id, days=1)[0]
    assert "005930" in it["title"]


def test_other_users_do_not_see_it(db_user):
    db, u = db_user
    record_audit(db, user_id=u.id, action="STRATEGY_PAUSE", instance_id=1,
                 meta={"strategy_id": 1, "symbol": "005930"})
    assert get_user_timeline(user_id=u.id + 10_000_000, days=1) == []


def test_no_db_session_does_not_raise():
    """세션이 없으면 조용히 포기한다 — 호출부의 메인 흐름을 막지 않는다."""
    assert record_audit(None, user_id=1, action="STRATEGY_PAUSE", meta={}) is None


def test_missing_meta_is_fine(db_user):
    db, u = db_user
    assert record_audit(db, user_id=u.id, action="INSTANCE_RESUME_STRATEGIES") is not None


# ─── 고객이 읽는 말 ──────────────────────────────────────────────


@pytest.mark.parametrize("event_type,expected", [
    ("STRATEGY_ENTRY_CONDITION_RETARGET", "진입 조건 변경"),
    ("STRATEGY_VENUE_RETARGET", "거래소 변경"),
    ("INSTANCE_RESUME_STRATEGIES", "예약매매 일괄 재개"),
])
def test_new_event_types_have_korean_titles(event_type, expected):
    """라벨이 없으면 고객 화면에 `STRATEGY_VENUE_RETARGET` 가 그대로 찍힌다."""
    assert _event_title(event_type, "", {}) == expected


def test_venue_subtitle_says_what_changed():
    # ★2026-10-02 (조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ) — 이 시험이 `"auto" in s and "nxt" in s` 로
    #   ★내부 id 가 고객에게 서는 것★ 을 단언해 결함을 고정하고 있었다. 두 쪽 다
    #   `VENUES` 한 벌의 한국어 이름으로 간다.
    s = _event_subtitle("STRATEGY_VENUE_RETARGET", {"from_venue": "auto", "to_venue": "nxt"})
    assert s == "거래소 자동 라우팅 (SOR) → 넥스트레이드"
    assert "nxt" not in s


def test_venue_subtitle_silent_when_half_known():
    """한쪽을 모르면 아무 말도 안 한다 — 「auto → None」 을 적지 않는다(§178)."""
    assert _event_subtitle("STRATEGY_VENUE_RETARGET", {"from_venue": "auto"}) == ""


def test_condition_subtitle_uses_new_name():
    s = _event_subtitle("STRATEGY_ENTRY_CONDITION_RETARGET", {"to_condition_name": "돌파 A"})
    assert "돌파 A" in s


def test_condition_subtitle_silent_without_name():
    assert _event_subtitle("STRATEGY_ENTRY_CONDITION_RETARGET", {"to_condition_id": 3}) == ""


def test_resume_subtitle_counts_only_when_countable():
    assert _event_subtitle("INSTANCE_RESUME_STRATEGIES", {"resumed": [1, 2, 3]}) == "재개 3건"
    # 못 세는 회는 「0건」 이라 하지 않는다.
    assert _event_subtitle("INSTANCE_RESUME_STRATEGIES", {}) == ""
    assert _event_subtitle("INSTANCE_RESUME_STRATEGIES", {"resumed": []}) == "재개 0건"
