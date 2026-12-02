"""모의투자 성과 — 자산군별 시드, 수익률, 5자산군 비교.

체험 고객이 실전 전환을 판단하는 근거가 되는 화면의 데이터다.
★사실 보고이지 투자 판단 제안이 아니다★ 어느 자산군을 하라거나 실전으로 가라는
해석을 붙이면 투자자문이 된다 — 숫자만 준다.
"""
import os
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


@pytest.fixture()
def db():
    """공유 세션 — 기존 테스트 관례를 따른다.

    ★DATABASE_URL 을 monkeypatch 해도 소용없다★ app.db.database 의 engine 은
    import 시점에 만들어지므로, 테스트가 늦게 바꾼 환경변수는 반영되지 않는다.
    (처음에 그렇게 짰다가 전체 스위트에서만 실패했다 — 단독 실행 때는 import 가
    새로 일어나 우연히 통과했다.)

    대신 **계좌를 매번 초기화**해 이전 실행분이 누적되지 않게 한다. DB 파일이
    남아 있어 두 번째 실행부터 거래 건수가 어긋나던 것이 원인이었다.
    """
    from app.db.database import Base, engine, SessionLocal
    Base.metadata.create_all(bind=engine)
    s = SessionLocal()
    yield s
    s.close()


def _fresh(db, user_id: int, market: str, seed: float | None = None):
    """계좌를 비우고 연다 — 테스트가 몇 번 돌아도 같은 출발점."""
    from app.services import paper_trading_service as pts
    cfg = pts.market_config(market)
    pts.reset_account(db, user_id, seed_cash=float(seed if seed is not None else cfg["seed_cash"]),
                      market=market)
    db.commit()


def _reset_all(db, user_id: int):
    from app.services import paper_trading_service as pts
    for m in pts.MARKETS:
        _fresh(db, user_id, m)


# ── 자산군별 시드 (2026-08-24 회귀) ───────────────────────────────────────

class TestMarketSeed:
    """★실제로 있었던 사고★ 설정에 달러 시드 7,000 을 두고도 계좌 생성에
    연결하지 않아, 새 고객의 **달러 계좌가 1천만 달러로 열렸다.** 연습이 되지
    않고 수익률도 의미를 잃는다."""

    def test_krw_markets_get_krw_seed(self, db):
        from app.services import paper_trading_service as pts
        from app.models.paper_account import PaperAccountState
        db.query(PaperAccountState).filter_by(user_id=900_001).delete()
        db.commit()
        for m in ("kr_stock", "crypto"):
            acc = pts.load_account(db, 900_001, m)
            assert acc.seed_cash == 10_000_000.0, m
            assert acc.cash == 10_000_000.0, m

    def test_usd_markets_get_usd_seed(self, db):
        from app.services import paper_trading_service as pts
        from app.models.paper_account import PaperAccountState
        db.query(PaperAccountState).filter_by(user_id=900_002).delete()
        db.commit()
        for m in ("us_stock", "spot", "futures"):
            acc = pts.load_account(db, 900_002, m)
            assert acc.seed_cash == 7_000.0, f"{m} 이 원화 시드로 열렸다"
            assert acc.cash == 7_000.0, m

    def test_seed_matches_config(self, db):
        """설정을 고치면 계좌도 따라와야 한다 — 손으로 옮겨 적힌 값이 없어야 한다."""
        from app.services import paper_trading_service as pts
        from app.models.paper_account import PaperAccountState
        db.query(PaperAccountState).filter_by(user_id=900_003).delete()
        db.commit()
        for m, cfg in pts.MARKETS.items():
            acc = pts.load_account(db, 900_003, m)
            assert acc.seed_cash == float(cfg["seed_cash"]), m

    def test_existing_account_keeps_its_seed(self, db):
        """이미 쓰던 계좌의 시드를 덮으면 안 된다 — 수익률 기준이 바뀐다."""
        from app.services import paper_trading_service as pts
        pts.reset_account(db, 900_004, seed_cash=123_456.0, market="crypto")
        db.commit()
        assert pts.load_account(db, 900_004, "crypto").seed_cash == 123_456.0


# ── 5자산군 비교 ──────────────────────────────────────────────────────────

class TestAllMarketsSummary:
    @pytest.mark.asyncio
    async def test_lists_every_market(self, db):
        from app.services import paper_trading_service as pts
        out = await pts.get_all_markets_summary(db, 900_010)
        assert {r["market"] for r in out["markets"]} == set(pts.MARKETS)

    @pytest.mark.asyncio
    async def test_untouched_markets_marked_not_started(self, db):
        """★거래가 없는 계좌를 '수익률 0%' 로 섞으면 안 된다★ 안 해본 것과
        본전인 것이 같아 보이고 평균이 왜곡된다."""
        from app.services import paper_trading_service as pts
        _reset_all(db, 900_011)
        out = await pts.get_all_markets_summary(db, 900_011)
        assert out["started_count"] == 0
        assert all(r["started"] is False for r in out["markets"])
        assert out["notice"], "구분해서 보라는 안내가 있어야 한다"

    @pytest.mark.asyncio
    async def test_comparable_needs_enough_samples(self, db):
        """청산 몇 건으로 승률을 단정하면 거짓말에 가깝다(§178)."""
        from app.services import paper_trading_service as pts
        from app.engine.paper_fill import BookLevel, MarketSnapshot
        snap = MarketSnapshot(
            code="KRW-BTC", last_price=100_000_000.0,
            asks=(BookLevel(price=100_000_000.0, qty=10),),
            bids=(BookLevel(price=101_000_000.0, qty=10),), source="t",
        )
        _fresh(db, 900_012, "crypto")
        acc = pts.load_account(db, 900_012, "crypto")
        acc.place_order("KRW-BTC", "buy", 0.001, snap, "시장가")
        acc.place_order("KRW-BTC", "sell", 0.001, snap, "시장가")
        pts.save_account(db, 900_012, acc, "crypto")

        out = await pts.get_all_markets_summary(db, 900_012)
        row = next(r for r in out["markets"] if r["market"] == "crypto")
        assert row["started"] is True
        assert row["closed_trades"] == 1
        assert out["comparable"] == [], "1건으로는 비교 대상이 아니다"

    @pytest.mark.asyncio
    async def test_return_is_percent_not_amount(self, db):
        """통화·크기가 다른 계좌는 %로만 비교된다."""
        from app.services import paper_trading_service as pts
        out = await pts.get_all_markets_summary(db, 900_013)
        for r in out["markets"]:
            assert "total_return_pct" in r
            assert r["currency"] in ("KRW", "USD")


# ── 성과 지표 ─────────────────────────────────────────────────────────────

class TestPerformanceFields:
    def test_recent_trend_hidden_when_sample_small(self, db):
        """추세를 지어내지 않는다 — 표본이 적으면 None."""
        from app.services import paper_trading_service as pts
        _fresh(db, 900_020, "crypto")
        acc = pts.load_account(db, 900_020, "crypto")
        assert acc.performance()["recent_win_rate"] is None

    def test_return_rate_uses_seed(self, db):
        from app.engine.paper_account import PaperAccount
        a = PaperAccount(cash=1_100.0, seed_cash=1_000.0)
        a.realized_pnl = 100.0
        assert a.performance()["realized_pnl_rate"] == pytest.approx(10.0)

    def test_days_active_none_without_trades(self, db):
        from app.engine.paper_account import PaperAccount
        assert PaperAccount().performance()["days_active"] is None
