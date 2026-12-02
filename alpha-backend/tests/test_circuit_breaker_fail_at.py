"""긴급정지 카드가 「그 거절이 **몇 시에** 났는지」를 말할 수 있어야 한다.

★고친 문제★
    ⛔ 긴급정지(연속실패) 로 멈춘 전략 카드는 여태 브로커가 준 사유 문자열
    (`last_fail_reason`)만 그대로 찍었다. 그 문자열에는 시각이 거의 들어 있지
    않아서, 고객도 우리도 **장중에 거절당한 것인지 15:30 이후에 거절당한 것인지**
    를 가릴 수 없었다. 원인이 전혀 다르다 —
        · 장중 거절  → 증거금·호가·종목 문제. 고쳐야 재개할 수 있다.
        · 장후 거절  → 그 시간대에 주문을 받는 거래소가 아니라서 난 거절.
                       그대로 재개하면 다음 날 같은 이유로 또 3연속 정지된다.
    카드에 적힌 「원인 확인 후 재개하세요」 는 확인할 근거가 없는 말이었다.

    → 사유를 쓰는 **두 자리 모두**에서 같은 순간에 시각도 남기고, 조회 응답이
      그 시각을 함께 내려준다. 없으면(옛 행·실패 이력 없음) None 이다 —
      모르는 시각을 지어내지 않는다(§178).
"""

import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    yield Session
    engine.dispose()


def _seed(Session):
    db = Session()
    try:
        u = m.User(username="fa_user", email="fa@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=10,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="pending_entry", expires_at=now + timedelta(days=3),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _load(Session, sid):
    db = Session()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        _ = (s.status, s.consecutive_failures, s.last_fail_reason, s.last_fail_at)
        db.expunge(s)
        return s
    finally:
        db.close()


class TestFailAtRecorded:
    def test_real_rejection_records_the_time(self, db_env):
        sid = _seed(db_env)
        before = datetime.now(timezone.utc)
        eng._apply_circuit_breaker(sid, "rejected", "주문가능금액이 부족합니다")
        s = _load(db_env, sid)
        assert s.last_fail_reason == "주문가능금액이 부족합니다"
        assert s.last_fail_at is not None, "사유는 남기면서 시각을 안 남기면 장중/장후를 못 가린다"
        at = s.last_fail_at
        if at.tzinfo is None:            # SQLite 는 naive 로 돌려준다 — 값 자체는 UTC
            at = at.replace(tzinfo=timezone.utc)
        assert before - timedelta(seconds=5) <= at <= datetime.now(timezone.utc) + timedelta(seconds=5)

    def test_market_closed_rejection_records_the_time_too(self, db_env):
        """★휴장 갈래에도 남아야 한다★ 카운터는 안 올려도 화면에는 그 사유가 뜬다.

        오히려 이 갈래야말로 시각이 중요하다 — 「장 시간이 아니다」 는 거절이
        몇 시에 났는지가 곧 원인이다.
        """
        sid = _seed(db_env)
        eng._apply_circuit_breaker(sid, "rejected", "장 종료 후에는 주문할 수 없습니다")
        s = _load(db_env, sid)
        assert s.consecutive_failures == 0, "휴장 사유는 실패로 세지 않는다(기존 규칙)"
        assert s.last_fail_reason == "장 종료 후에는 주문할 수 없습니다"
        assert s.last_fail_at is not None

    def test_time_is_refreshed_with_each_new_reason(self, db_env):
        """사유만 갱신하고 시각을 옛것으로 두면 화면이 거짓말을 한다(§178)."""
        sid = _seed(db_env)
        eng._apply_circuit_breaker(sid, "rejected", "첫 번째 거절")
        first = _load(db_env, sid).last_fail_at
        eng._apply_circuit_breaker(sid, "rejected", "두 번째 거절")
        second = _load(db_env, sid)
        assert second.last_fail_reason == "두 번째 거절"
        assert second.last_fail_at >= first

    def test_never_failed_strategy_has_no_time(self, db_env):
        """실패한 적이 없으면 비어 있어야 한다 — 화면은 그때 시각을 안 적는다."""
        sid = _seed(db_env)
        eng._apply_circuit_breaker(sid, "filled", None)
        assert _load(db_env, sid).last_fail_at is None


class TestFailAtExposed:
    def test_response_carries_the_time(self):
        """DB 에만 남고 응답에 없으면 화면은 여전히 못 적는다."""
        from app.api.routes.scheduled_strategy import _to_dict, ScheduledStrategyOut

        class _S:
            def __getattr__(self, k):       # 안 쓰는 필드는 전부 None
                return None
            id = 1
            user_id = 1
            instance_id = 1
            asset_class = "stock"
            symbol = "005930"
            symbol_name = "삼성전자"
            entry_condition_type = "market"
            entry_size_type = "shares"
            status = "paused"
            exit_reason = "circuit_breaker"
            last_fail_reason = "주문가능금액이 부족합니다"
            last_fail_at = datetime(2026, 9, 11, 6, 42, tzinfo=timezone.utc)

        body = _to_dict(_S())
        assert body["last_fail_at"] == "2026-09-11T06:42:00+00:00"
        assert "last_fail_at" in ScheduledStrategyOut.model_fields

    def test_missing_time_is_none_not_a_guess(self):
        from app.api.routes.scheduled_strategy import _to_dict

        class _S:
            def __getattr__(self, k):
                return None
            id = 1
            user_id = 1
            instance_id = 1
            asset_class = "stock"
            symbol = "005930"
            symbol_name = ""
            entry_condition_type = "market"
            entry_size_type = "shares"
            status = "pending_entry"
            exit_reason = ""
            last_fail_reason = ""

        assert _to_dict(_S())["last_fail_at"] is None


class TestMigrationPresent:
    def test_existing_deployments_get_the_column(self):
        """운영 DB 는 이미 만들어져 있다 — 런타임 마이그레이션이 없으면 조회가 깨진다."""
        from app.db.runtime_migrations import PENDING_COLUMNS

        assert any(t == "scheduled_strategies" and c == "last_fail_at"
                   for t, c, _ in PENDING_COLUMNS)
