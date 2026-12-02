# -*- coding: utf-8 -*-
"""폰에 오는 매도 알림 제목이 «고객 말» 로 사유를 적는가 (조각 ᵈʳᵛ-ˣʳˡᵃᵇ).

★고친 문제 (2026-09-27 · 소스로 셌다 · 추측 0건)★
    이 엔진은 청산 사유의 한글 이름표를 **이미 갖고 있다**
    (`_EXIT_REASON_LABELS`·`_exit_reason_label` — `:1206` 대) 그리고 화면 카드의
    🔍 줄은 그것을 쓴다(`_execute_exit:2255` · `_split_sell_tranche:3565`).
    그런데 **고객 폰으로 나가는 푸시 제목 두 자리만** 내부 이름을 그대로 실었다:

      · 전량 청산 — `f"… 예약 매도 체결 — 삼성전자 ({exit_reason})"`  → `(take_profit)`
      · 분할 매도 — `f"… 분할 매도 2/3회 — 삼성전자 ({reason})"`      → `(take_profit)`

    즉 같은 청산 한 회를 카드는 「익절」이라 부르고 알림은 `take_profit` 이라 불렀다.
    `_notify` 는 폰 푸시와 **앱 알림함**에 같은 제목을 싣는다 — 돈을 낸 고객이 읽는
    자리다. 닿는 사유 넷(`take_profit`·`stop_loss`·`trailing_stop`·`hold_line_stop`)이
    전부 표에 있는데도 한 자리만 안 자란 것이라, BACKLOG 가 되풀이해 적어 온
    「판정이 한쪽만 자랐다」 부류 그대로다.

여기서 못질하는 계약:
  · 두 알림 제목이 카드와 **같은 낱말**을 쓴다(`_exit_reason_label` 한 벌).
  · 모르는 사유는 **원문 그대로** 간다 — 지어낸 한글이 틀리면 고객이 증권사에
    물을 근거가 사라진다(§178).
  · 본문·카테고리·그 밖의 글자는 **한 글자도 안 바뀐다**.
"""

import inspect
import re
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


class _Res:
    """브로커 OrderResult 흉내 — 체결가·수량이 있으면 «확정»."""

    def __init__(self, success=True, order_no="A1", filled_qty=40, filled_price=74000.0):
        self.message = "정상처리"
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


@pytest.fixture
def env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    notify = AsyncMock()
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", notify)
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    yield Session, notify
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="xrl_user", email="xrl@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            status="exiting", entry_fill_qty=40, entry_fill_price=70000.0,
            entry_filled_at=now - timedelta(hours=2),
            expires_at=now + timedelta(days=3), user_consent_at=now,
            last_check_note="조건 감시 중",
        )
        fields.update(over)
        s = m.ScheduledStrategy(**fields)
        db.add(s)
        db.commit()
        db.refresh(s)
        db.expunge(s)
        return s
    finally:
        db.close()


def _titles(notify):
    """`_notify` 가 받은 제목들 — 위치인자 첫째가 제목이다."""
    return [c.args[0] for c in notify.await_args_list if c.args]


class TestSplitSellNotifyTitle:
    @pytest.mark.asyncio
    async def test_title_says_익절_not_take_profit(self, env):
        Session, notify = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)

        titles = _titles(notify)
        assert titles, "분할 매도 조각이 알림을 한 통도 안 냈다"
        t = titles[-1]
        assert "분할 매도 1/2회" in t, t
        assert "(익절)" in t, f"내부 이름이 그대로 갔다: {t}"
        assert "take_profit" not in t, f"내부 이름이 그대로 갔다: {t}"

    @pytest.mark.asyncio
    async def test_hold_line_stop_gets_its_own_words(self, env):
        Session, notify = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=69000.0))

        await eng._split_sell_tranche(s, broker, 69000.0, "hold_line_stop", True)

        t = _titles(notify)[-1]
        assert "(보유선 이탈)" in t, t
        assert "hold_line_stop" not in t, t

    @pytest.mark.asyncio
    async def test_unknown_reason_is_passed_through_verbatim(self, env):
        """★지어내지 않는다(§178)★ 표에 없는 사유는 원문 그대로 가야 한다."""
        Session, notify = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))

        await eng._split_sell_tranche(s, broker, 74000.0, "some_new_reason", True)

        assert "(some_new_reason)" in _titles(notify)[-1]

    @pytest.mark.asyncio
    async def test_body_and_category_did_not_change(self, env):
        """제목만 고쳤다 — 본문·카테고리는 종전 그대로다."""
        Session, notify = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_qty=20, filled_price=74000.0))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)

        call = notify.await_args_list[-1]
        assert "청산가 74000.0000" in call.args[1]
        assert f"전략 #{s.id}" in call.args[1]
        # 익절은 「목표 도달 알림」 토글이다(`exit_push_category`).
        assert call.kwargs.get("category") == "target"


class TestFullExitNotifyTitle:
    """전량 청산(`_evaluate_one`) 쪽 — 같은 규약이 서는지 본다.

    ★왜 소스로 재는가★ `_evaluate_one` 은 시세·브로커·장시간·인스턴스 게이트를 줄줄이
    지나야 이 알림 자리에 닿는다. 이 저장소는 그런 자리를 `inspect.getsource` 로
    못질해 왔다(`test_scheduled_half_sell_blocks_exit.TestTheCallerActuallyUsesIt`).
    그 규약을 그대로 따른다 — 판정 자체는 위 네 건이 **실제로 돌려** 재고 있다.
    """

    def test_the_title_goes_through_the_label(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "예약 매도 체결" in src, "알림 제목이 사라졌다 — 이 시험을 다시 써야 한다"
        assert "_exit_reason_label(exit_reason)" in src, (
            "전량 청산 알림이 내부 이름(`take_profit`)을 그대로 고객에게 보낸다"
        )
        assert "({exit_reason})" not in src, "옛 꼴이 남아 있다"

    def test_every_reason_that_reaches_this_title_has_a_name(self):
        """`_check_exit_condition` 이 내는 사유가 전부 표에 있는지 센다."""
        cond = inspect.getsource(eng._check_exit_condition)
        reasons = set(re.findall(r'return "([a-z_]+)"', cond))
        assert reasons, "사유를 한 건도 못 셌다 — 이 시험을 다시 써야 한다"
        missing = sorted(r for r in reasons if r not in eng._EXIT_REASON_LABELS)
        assert not missing, f"{missing} 사유가 이름 없이 폰 알림 제목에 나간다"
