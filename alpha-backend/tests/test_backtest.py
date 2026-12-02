"""
test_backtest.py — 백테스트 엔진 + 성과 투명성 API 테스트
=========================================================
커버 대상:
  · app/services/backtest/engine.py        (순수 함수 — 외부 네트워크 불필요)
  · app/api/routes/backtest_engine.py      (POST /api/backtest/simulate,
                                            GET /api/backtest/strategy/{id},
                                            GET /api/backtest/performance/summary)

정직 원칙(§178): 아래 합성 캔들은 '엔진'의 단위 테스트 입력일 뿐 고객 노출 데이터가
아니다. 실서비스는 실데이터(업비트/FDR/ccxt)만 사용하며, 캔들 부족 시 엔진이
status='insufficient_data' 로 정직 반환한다.
"""
import pytest
from datetime import datetime, timezone, timedelta
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.services.backtest import engine as bt


# ─────────────────────────────────────────────────────────────────────────────
# 합성 캔들 헬퍼 (엔진 단위 입력)
# ─────────────────────────────────────────────────────────────────────────────
def candles_from_closes(closes, ohlc_flat=True):
    """종가 리스트 → 엔진 캔들 리스트. ohlc_flat=True 면 O/H/L=종가(웨크 없음)."""
    out = []
    base = datetime(2026, 1, 1)
    for i, c in enumerate(closes):
        d = (base + timedelta(days=i)).strftime("%Y-%m-%d")
        out.append({"date": d, "open": c, "high": c, "low": c, "close": c, "volume": 1000.0})
    return out


def uptrend(n=40, start=100.0, step_pct=3.0):
    return [start * ((1 + step_pct / 100.0) ** i) for i in range(n)]


def downtrend(n=40, start=100.0, step_pct=3.0):
    return [start * ((1 - step_pct / 100.0) ** i) for i in range(n)]


# ═════════════════════════════════════════════════════════════════════════════
# 1) 엔진 순수 함수 단위 테스트 (외부 네트워크 없음)
# ═════════════════════════════════════════════════════════════════════════════
class TestEnginePure:
    def test_uptrend_win_rate_100(self):
        """상승추세 + 목표수익 작고 손절 큼 → 전 거래 익절(승률 100%)."""
        res = bt.run_backtest(
            candles_from_closes(uptrend()),
            {"type": "strategy", "entry": {"type": "market"},
             "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
            "1d",
        )
        assert res["status"] == "ok"
        assert res["trade_count"] > 0
        assert res["win_rate"] == 100.0
        assert res["total_return_pct"] > 0
        assert all(t["exit_reason"] == "take_profit" for t in res["trades"])

    def test_downtrend_all_losses(self):
        """하락추세 + 손절 작고 목표 큼 → 전 거래 손절(승률 0%)."""
        res = bt.run_backtest(
            candles_from_closes(downtrend()),
            {"type": "strategy", "entry": {"type": "market"},
             "target_profit_pct": 50.0, "stop_loss_pct": 1.0},
            "1d",
        )
        assert res["status"] == "ok"
        assert res["win_rate"] == 0.0
        assert res["total_return_pct"] < 0
        assert res["mdd_pct"] > 0

    def test_max_drawdown_helper_accuracy(self):
        """MDD 계산 정확성 — 1.2 고점에서 0.9 저점 → 25%."""
        assert bt.max_drawdown_pct([1.0, 1.2, 0.9, 1.0]) == pytest.approx(25.0)
        assert bt.max_drawdown_pct([1.0, 1.0, 1.0]) == 0.0
        assert bt.max_drawdown_pct([]) == 0.0

    def test_engine_mdd_from_rise_then_fall(self):
        """엔진 MDD 정확성 — 100→150→75 보유(목표/손절 비활성) → equity 1.5→0.75 → MDD 50%."""
        rise = [100 + i * (50 / 15) for i in range(16)]      # 100..150
        fall = [150 - (i + 1) * (75 / 15) for i in range(15)]  # 145..75
        closes = rise + fall                                  # 31봉
        res = bt.run_backtest(
            candles_from_closes(closes),
            {"type": "strategy", "entry": {"type": "market"},
             "target_profit_pct": 0.0, "stop_loss_pct": 0.0},  # 청산선 비활성 → 만기까지 보유
            "1d",
        )
        assert res["status"] == "ok"
        assert res["mdd_pct"] == pytest.approx(50.0, abs=1.0)
        assert res["total_return_pct"] == pytest.approx(-25.0, abs=1.0)

    def test_insufficient_data_honest(self):
        """캔들 30봉 미만 → status='insufficient_data' 정직 반환(가짜 수익 없음)."""
        res = bt.run_backtest(
            candles_from_closes([100.0] * 20),
            {"type": "strategy", "entry": {"type": "market"}},
            "1d",
        )
        assert res["status"] == "insufficient_data"
        assert res["trade_count"] == 0
        assert res["trades"] == []
        assert "§178" in res["reason"]

    def test_condition_rule_path_reuses_indicators(self):
        """조건식 rule — price < 큰값(항상 충족) → 상승추세에서 익절 반복."""
        res = bt.run_backtest(
            candles_from_closes(uptrend()),
            {"type": "condition",
             "rules": [{"indicator": "price", "op": "<", "value": 1e12, "params": {}}],
             "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
            "1d",
        )
        assert res["status"] == "ok"
        assert res["trade_count"] > 0
        assert res["win_rate"] == 100.0

    def test_condition_rsi_oversold_downtrend(self):
        """조건식 RSI<30 — 하락추세에서 신호 발생(엔진이 condition_engine 지표 재사용)."""
        res = bt.run_backtest(
            candles_from_closes([200.0 - i for i in range(60)]),
            {"type": "condition",
             "rules": [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}],
             "target_profit_pct": 5.0, "stop_loss_pct": 3.0},
            "1d",
        )
        assert res["status"] == "ok"  # 실행됐고(충분한 봉), 결과 숫자 정직 산출

    def test_invalid_rule_type_raises(self):
        with pytest.raises(bt.BacktestError):
            bt.run_backtest(candles_from_closes(uptrend()), {"type": "hoge"}, "1d")

    def test_invalid_condition_rules_raises(self):
        with pytest.raises(bt.BacktestError):
            bt.run_backtest(
                candles_from_closes(uptrend()),
                {"type": "condition", "rules": [{"indicator": "nope", "op": "<", "value": 1}]},
                "1d",
            )

    def test_normalize_drops_bad_candles(self):
        raw = [{"close": 0}, {"close": -5}, {"close": 100}, {"open": 1, "high": 2, "low": 1, "close": 2}]
        norm = bt.normalize_candles(raw)
        assert len(norm) == 2 and all(c["close"] > 0 for c in norm)

    def test_sharpe_none_for_unknown_interval(self):
        """연율화 불명확 주기(예: 1h) → sharpe=None (정직)."""
        res = bt.run_backtest(
            candles_from_closes(uptrend()),
            {"type": "strategy", "entry": {"type": "market"},
             "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
            "1h",
        )
        assert res["sharpe"] is None

    def test_dca_lowers_average_entry(self):
        """분할매수(DCA) — 하락 중 추가매수로 평단 하락 → 반등 시 익절 가능."""
        # 100에서 하락 후 반등: 평단이 낮아져 최종 익절
        closes = [100 - i * 2 for i in range(20)] + [70 + i * 3 for i in range(20)]
        res = bt.run_backtest(
            candles_from_closes(closes),
            {"type": "strategy", "entry": {"type": "price_below", "value": 100},
             "target_profit_pct": 5.0, "stop_loss_pct": 90.0,
             "dca": {"max_tiers": 3, "drop_pct": 5.0, "multiplier": 1.0}},
            "1d",
        )
        assert res["status"] == "ok"
        # DCA 로 2차수 이상 체결된 거래가 존재
        assert any(t.get("tiers", 1) >= 2 for t in res["trades"])


# ═════════════════════════════════════════════════════════════════════════════
# 2) HTTP — POST /api/backtest/simulate (격리 앱, 인증은 conftest override)
# ═════════════════════════════════════════════════════════════════════════════
@pytest.fixture()
def sim_client():
    from app.api.routes.backtest_engine import router
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


class TestSimulateApi:
    def test_bad_asset_class_400(self, sim_client):
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "005930", "asset_class": "mars",
            "rule": {"type": "strategy", "entry": {"type": "market"}},
        })
        assert r.status_code == 400

    def test_bad_rule_type_400(self, sim_client):
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "005930", "asset_class": "stock",
            "rule": {"type": "hoge"},
        })
        assert r.status_code == 400

    def test_empty_symbol_400(self, sim_client):
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "  ", "asset_class": "stock",
            "rule": {"type": "strategy", "entry": {"type": "market"}},
        })
        assert r.status_code == 400

    def test_missing_rule_422(self, sim_client):
        # rule 은 필수 필드 → pydantic 422
        r = sim_client.post("/api/backtest/simulate", json={"symbol": "005930"})
        assert r.status_code == 422

    def test_success_with_mocked_candles(self, sim_client, monkeypatch):
        """네트워크 없이 성공 경로 검증 — 캔들 소스만 monkeypatch."""
        import app.api.routes.backtest_engine as route_mod

        async def fake_fetch(req, days):
            return candles_from_closes(uptrend())

        monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "BTC", "asset_class": "crypto", "interval": "1d",
            "rule": {"type": "strategy", "entry": {"type": "market"},
                     "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "ok"
        assert body["win_rate"] == 100.0
        assert body["symbol"] == "BTC" and body["asset_class"] == "crypto"
        assert "보장" in body["notice"]  # 수익 미보장 고지 존재

    # ── 국내 선물·옵션 — 구버전 앱이 여기까지 와도 사유가 바뀌지 않는다 ──────────
    #
    # 화면 셋은 이미 막았지만 자동 업데이트를 안 받은 앱은 그대로 요청을 만든다.
    # 그 요청이 바이낸스까지 다녀와 '데이터 부족' 만 남기던 것이 이 가드로 사라진다.

    #: 화면 가드(`backtestPreviewScope.ts` PC·폰)와 **한 글자도 같아야 하는** 사유 본문.
    #: ★여기 적어 두기만 해서는 갈라지는 것을 못 잡는다★ 실제로 2026-09-07 ~ 10-03
    #: 사이 화면 둘만 고쳐지고 이 상수는 옛 말로 남아 있었는데 이 시험은 초록이었다.
    #: 그래서 TS 두 파일을 **직접 읽어** 대조하는 시험을 따로 세웠다 —
    #: `test_kr_derivative_note_parity.py`. 이 상수는 서버 쪽 회귀만 센다.
    KR_DERIV_TAIL = (
        "은 과거 성과 미리보기를 아직 지원하지 않습니다 — 과거 일봉을 받아올 곳이 "
        "없어 어떤 종목코드를 넣어도 결과가 나오지 않습니다. 종목 문제가 아니니 다른 월물로 "
        "다시 눌러 보지 않으셔도 됩니다. 가격이하·가격이상·즉시 진입은 등록과 조건 감시·"
        "기록이 정상적으로 되고, 지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 "
        "등록되지 않습니다 — 다만 이 자산군은 지금 주문이 증권사로 전송되지 않습니다"
        "(모의투자로 켜셔도 같습니다)."
    )

    def _boom_fetch(self, monkeypatch):
        """캔들 조회에 닿으면 실패하게 둔다 — '나가기 전에' 막혔음을 못 박는다."""
        import app.api.routes.backtest_engine as route_mod

        async def fake_fetch(req, days):
            raise AssertionError("국내 선물·옵션은 캔들 소스에 닿으면 안 된다")

        monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)

    def test_kr_futures_code_blocked_before_fetch(self, sim_client, monkeypatch):
        """접혀 온 asset_class='futures' + 국내 선물 코드 → 바이낸스에 안 간다."""
        self._boom_fetch(monkeypatch)
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "101W9000", "asset_class": "futures",
            "rule": {"type": "strategy", "entry": {"type": "market"}},
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "insufficient_data"
        assert body["reason"] == "국내 선물" + self.KR_DERIV_TAIL
        # '데이터 부족' 로만 읽히지 않도록 사유가 종목을 탓하지 않는다
        assert "종목 문제가 아니니" in body["reason"]
        assert body["symbol"] == "101W9000"
        assert body["trades"] == [] and body["trade_count"] == 0

    def test_kr_options_code_says_options(self, sim_client, monkeypatch):
        """2xx·3xx 는 옵션 상품코드다 — 라벨만 갈리고 사유 문장은 같다."""
        self._boom_fetch(monkeypatch)
        for code in ("201S3320", "301S3320"):
            r = sim_client.post("/api/backtest/simulate", json={
                "symbol": code, "asset_class": "futures",
                "rule": {"type": "strategy", "entry": {"type": "market"}},
            })
            assert r.status_code == 200, r.text
            assert r.json()["reason"] == "국내 옵션" + self.KR_DERIV_TAIL

    def test_explicit_kr_asset_class_not_400(self, sim_client, monkeypatch):
        """접지 않고 kr_futures 그대로 보내도 400 이 아니라 같은 사유가 돌아온다."""
        self._boom_fetch(monkeypatch)
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "KOSPI200F", "asset_class": "kr_futures",
            "rule": {"type": "strategy", "entry": {"type": "market"}},
        })
        assert r.status_code == 200, r.text
        assert r.json()["reason"] == "국내 선물" + self.KR_DERIV_TAIL

    def test_global_futures_symbol_not_blocked(self, sim_client, monkeypatch):
        """★막는 쪽으로 넘기지 않는다★ binance 의 `1000PEPE` 는 그대로 돌아야 한다."""
        import app.api.routes.backtest_engine as route_mod

        async def fake_fetch(req, days):
            return candles_from_closes(uptrend())

        monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)
        for code in ("1000PEPE", "BTCUSDT", "005930", "AAPL"):
            r = sim_client.post("/api/backtest/simulate", json={
                "symbol": code, "asset_class": "futures",
                "rule": {"type": "strategy", "entry": {"type": "market"},
                         "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
            })
            assert r.status_code == 200, r.text
            assert r.json()["status"] == "ok", code

    def test_insufficient_with_mocked_candles(self, sim_client, monkeypatch):
        import app.api.routes.backtest_engine as route_mod

        async def fake_fetch(req, days):
            return candles_from_closes([100.0] * 10)  # 30봉 미만

        monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "005930", "asset_class": "stock",
            "rule": {"type": "strategy", "entry": {"type": "market"}},
        })
        assert r.status_code == 200
        assert r.json()["status"] == "insufficient_data"


@pytest.mark.real_auth
def test_simulate_requires_auth_returns_401_or_403():
    """미인증 요청은 401/403 (conftest override 미적용 — 실제 인증 게이트 확인)."""
    from app.api.routes.backtest_engine import router
    app = FastAPI()
    app.include_router(router)
    client = TestClient(app)
    r = client.post("/api/backtest/simulate", json={
        "symbol": "005930", "asset_class": "stock",
        "rule": {"type": "strategy", "entry": {"type": "market"}},
    })
    assert r.status_code in (401, 403)


# ═════════════════════════════════════════════════════════════════════════════
# 3) HTTP — 전략 백테스트 + 성과 요약 (in-memory SQLite)
# ═════════════════════════════════════════════════════════════════════════════
from app.db.database import Base, get_db          # noqa: E402
from app.api.deps import get_current_user          # noqa: E402
from app.models.models import User, ScheduledStrategy  # noqa: E402
from app.api.routes.backtest_engine import router as bt_router  # noqa: E402


@pytest.fixture()
def db_ctx():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    u1 = User(username="bt_u1", email="bt1@test.local", hashed_password="x", is_active=True)
    session.add(u1)
    session.commit()
    session.refresh(u1)

    app = FastAPI()
    app.include_router(bt_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    tu = User()
    tu.id = u1.id
    tu.is_active = True
    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: tu

    client = TestClient(app)
    yield {"client": client, "session": session, "user": u1, "Session": TestSession}
    session.close()


def _mk_strategy(session, user_id, **kw):
    now = datetime.now(timezone.utc)
    defaults = dict(
        user_id=user_id, instance_id=1, asset_class="stock", symbol="005930",
        symbol_name="삼성전자", entry_condition_type="market", entry_value=0.0,
        take_profit_pct=2.0, stop_loss_pct=1.5, status="exited",
        expires_at=now + timedelta(days=7), user_consent_at=now,
    )
    defaults.update(kw)
    s = ScheduledStrategy(**defaults)
    session.add(s)
    session.commit()
    session.refresh(s)
    return s


class TestStrategyBacktest:
    def test_strategy_not_found_404(self, db_ctx):
        r = db_ctx["client"].get("/api/backtest/strategy/999999")
        assert r.status_code == 404

    def test_strategy_backtest_with_mocked_candles(self, db_ctx, monkeypatch):
        import app.api.routes.backtest_engine as route_mod

        async def fake_fetch(req, days):
            return candles_from_closes(uptrend())

        monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)
        s = _mk_strategy(
            db_ctx["session"], db_ctx["user"].id,
            entry_condition_type="market", take_profit_pct=1.0, stop_loss_pct=50.0,
            status="pending_entry",
        )
        r = db_ctx["client"].get(f"/api/backtest/strategy/{s.id}?months=6")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "ok"
        assert body["strategy_id"] == s.id
        assert body["applied_rule"]["type"] == "strategy"
        assert body["win_rate"] == 100.0


class TestPerformanceSummary:
    def test_summary_empty_honest(self, db_ctx):
        r = db_ctx["client"].get("/api/backtest/performance/summary")
        assert r.status_code == 200
        body = r.json()
        assert body["closed_count"] == 0
        assert body["win_rate"] == 0.0
        assert body["best"] is None
        assert "보장" in body["notice"]

    def test_summary_aggregates_closed_strategies(self, db_ctx):
        sess, uid = db_ctx["session"], db_ctx["user"].id
        _mk_strategy(sess, uid, symbol="005930", realized_pnl_pct=5.0)    # 승
        _mk_strategy(sess, uid, symbol="000660", realized_pnl_pct=-2.0)   # 패
        _mk_strategy(sess, uid, symbol="BTC", asset_class="crypto", realized_pnl_pct=10.0)  # 승
        r = db_ctx["client"].get("/api/backtest/performance/summary")
        assert r.status_code == 200
        body = r.json()
        assert body["closed_count"] == 3
        assert body["win_count"] == 2
        assert body["win_rate"] == pytest.approx(66.67, abs=0.1)
        assert body["best"]["realized_pnl_pct"] == 10.0
        assert body["worst"]["realized_pnl_pct"] == -2.0
        assert "stock" in body["by_asset_class"] and "crypto" in body["by_asset_class"]
        assert body["by_asset_class"]["stock"]["closed_count"] == 2
