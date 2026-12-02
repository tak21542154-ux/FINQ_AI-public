"""폰 「예약매매」 탭 '전략 성과' 카드가 **합계에 섞인 연습분을 갈라 밝히는지**.

배경(2026-09-19 · BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ¹²ᵃ¹ᵇ`): 이 카드의 여섯 타일은
모의투자(연습) 청산과 실계좌 청산을 **한 수로** 더해 「총 실현손익」 이라고 적었다.
모의로 +125만원을 본 고객은 그 돈을 찾을 수 없다(§178).

★빼지 않는다 — 갈라 적는다★ 합계에서 빼면 그 청산이 화면에서 통째로 사라진다.
전 기간 카드(`profit_aggregator.lifetime_realized`)·장 마감 알림(`closing_pnl`)이
고른 것과 **같은 길**이다. 그래서 이 파일이 지키는 것은 둘이다 —
  ⑴ `total_realized_pnl`·`closed_trades`·`win_rate` 는 **한 원도 안 바뀐다**
  ⑵ `paper_closed_trades`·`paper_realized_pnl` 이 그중 연습분을 밝힌다
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes.scheduled_strategy import my_scheduled_performance
from app.db.database import Base
from app.models.models import ScheduledStrategy, TradingInstance, User
from app.models.trade_log import CYCLE_EXIT_EVENT, TradeLog

RATE = 1350.0


@pytest.fixture(autouse=True)
def _fixed_fx(monkeypatch):
    monkeypatch.setenv("FX_USD_KRW", str(RATE))
    from app.services import fx_rate
    monkeypatch.setattr(fx_rate, "_CACHE", {}, raising=False)
    yield


@pytest.fixture
def db():
    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng)
    s = sessionmaker(bind=eng)()
    yield s
    s.close()


@pytest.fixture
def user(db):
    u = User(email="p@x.com", username="p", hashed_password="x")
    db.add(u)
    db.commit()
    return u


def _instance(db, user_id: int, instance_id: int, is_mock: bool):
    """계좌 한 개. ★기본값을 쓰지 않는다★ — 모델 기본값에 기대면 시험이 저도
    모르게 갈래를 뒤집는다."""
    db.add(TradingInstance(id=instance_id, user_id=user_id, name="계좌",
                           broker_type="kis", asset_class="stock",
                           account_no="X", status="running", is_mock=is_mock))
    db.commit()


def _exited(db, user, instance_id, pnl, *, asset_class="stock", pct=1.0):
    """재무장하지 않고 끝난 사이클 — 행이 `exited` 로 남는다."""
    when = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=instance_id, symbol="005930",
        symbol_name="삼성전자", asset_class=asset_class, status="exited",
        realized_pnl=pnl, realized_pnl_pct=pct, exit_reason="take_profit",
        exit_filled_at=when, expires_at=when, user_consent_at=when,
    ))
    db.commit()


def _rearmed(db, user, instance_id, pnl, *, asset_class="stock", pct=1.0):
    """재무장된 사이클 — 행은 `pending_entry` 로 돌아갔고 장부에만 남는다."""
    db.add(TradeLog(
        user_id=user.id, instance_id=instance_id, strategy_id=1,
        source="recursive", event=CYCLE_EXIT_EVENT, side="SELL",
        asset_class=asset_class, symbol="005930", symbol_name="삼성전자",
        status="SUCCESS", is_mock=False,
        meta_json=json.dumps({"cycle": 2, "realized_pnl": pnl,
                              "realized_pnl_pct": pct,
                              "exit_reason": "take_profit"}),
    ))
    db.commit()


def _perf(db, user):
    return my_scheduled_performance(current_user=user, db=db)


class TestPaperSplit:
    def test_모의계좌_청산은_연습분으로_밝혀진다(self, db, user):
        _instance(db, user.id, 1, is_mock=False)
        _instance(db, user.id, 2, is_mock=True)
        _exited(db, user, 1, 100_000)
        _exited(db, user, 2, 1_250_000)

        r = _perf(db, user)
        # ⑴ 합계는 한 원도 안 바뀐다 — 빼지 않는다.
        assert r["closed_trades"] == 2
        assert r["total_realized_pnl"] == 1_350_000
        # ⑵ 그중 연습분이 얼마인지 밝힌다.
        assert r["paper_closed_trades"] == 1
        assert r["paper_realized_pnl"] == 1_250_000

    def test_실계좌만_굴린_고객은_0건이다(self, db, user):
        _instance(db, user.id, 1, is_mock=False)
        _exited(db, user, 1, 100_000)

        r = _perf(db, user)
        assert r["paper_closed_trades"] == 0
        assert r["paper_realized_pnl"] == 0.0

    def test_재무장된_사이클도_계좌를_가른다(self, db, user):
        """장부(`cycle_exit`) 행도 같은 자로 갈린다 — 두 장부가 다른 기준을
        쓰면 같은 카드 안에서 연습분이 한쪽만 세어진다."""
        _instance(db, user.id, 2, is_mock=True)
        _rearmed(db, user, 1, 30_000)

        r = _perf(db, user)
        assert r["closed_trades"] == 1
        assert r["paper_closed_trades"] == 0  # instance_id=1 은 계좌 행이 없다

    def test_모의계좌의_재무장_사이클(self, db, user):
        _instance(db, user.id, 7, is_mock=True)
        db.add(TradeLog(
            user_id=user.id, instance_id=7, strategy_id=1,
            source="recursive", event=CYCLE_EXIT_EVENT, side="SELL",
            asset_class="stock", symbol="005930", symbol_name="삼성전자",
            status="SUCCESS", is_mock=True,
            meta_json=json.dumps({"cycle": 3, "realized_pnl": 44_000,
                                  "realized_pnl_pct": 2.0,
                                  "exit_reason": "take_profit"}),
        ))
        db.commit()

        r = _perf(db, user)
        assert r["closed_trades"] == 1
        assert r["paper_closed_trades"] == 1
        assert r["paper_realized_pnl"] == 44_000

    def test_계좌_행을_못_찾은_청산은_모의라_하지_않는다(self, db, user):
        """단정하느니 말을 아낀다 — 전 기간 카드와 같은 규약."""
        _instance(db, user.id, 1, is_mock=True)
        _exited(db, user, 99, 500_000)   # 99 번 계좌는 표에 없다

        r = _perf(db, user)
        assert r["closed_trades"] == 1
        assert r["paper_closed_trades"] == 0
        assert r["paper_realized_pnl"] == 0.0

    def test_외화_연습분도_원으로_환산해_밝힌다(self, db, user):
        """타일이 '원' 을 붙여 띄우므로 연습분도 같은 단위여야 검산이 된다."""
        _instance(db, user.id, 3, is_mock=True)
        _exited(db, user, 3, 50.0, asset_class="us_stock")

        r = _perf(db, user)
        assert r["paper_closed_trades"] == 1
        assert r["paper_realized_pnl"] == pytest.approx(50.0 * RATE)

    def test_승률과_승패_수는_안_바뀐다(self, db, user):
        """갈라 밝히는 것이지 빼는 것이 아니다 — 판정 타일은 종전 그대로다."""
        _instance(db, user.id, 1, is_mock=False)
        _instance(db, user.id, 2, is_mock=True)
        _exited(db, user, 1, 10_000)
        _exited(db, user, 2, -5_000)

        r = _perf(db, user)
        assert (r["wins"], r["losses"], r["win_rate"]) == (1, 1, 50.0)
        assert r["paper_closed_trades"] == 1
        assert r["paper_realized_pnl"] == -5_000

    def test_청산이_하나도_없으면_0건이다(self, db, user):
        r = _perf(db, user)
        assert r["closed_trades"] == 0
        assert r["paper_closed_trades"] == 0
        assert r["paper_realized_pnl"] == 0.0


class TestPaperSplitUnknown:
    def test_계좌_표를_못_읽으면_0건이라_말하지_않는다(self, db, user, monkeypatch):
        """`None` 은 「모의 0건」 이 아니라 「못 갈랐다」 다(§178).
        화면은 이때 종전과 똑같이 한 글자도 안 낸다."""
        _instance(db, user.id, 1, is_mock=True)
        _exited(db, user, 1, 100_000)

        from app.services import profit_aggregator

        def _boom(db_, uid):
            return None
        monkeypatch.setattr(profit_aggregator, "paper_instance_ids", _boom)

        r = _perf(db, user)
        assert r["closed_trades"] == 1
        assert r["total_realized_pnl"] == 100_000   # 합계는 그대로
        assert r["paper_closed_trades"] is None
        assert r["paper_realized_pnl"] is None
