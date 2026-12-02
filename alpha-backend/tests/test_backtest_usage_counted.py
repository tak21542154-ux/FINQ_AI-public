"""test_backtest_usage_counted.py — 「내 라이선스 › 백테스트 (최근 30일)」의 수가 **산 수인가**

배경(2026-09-30 · 소스로 셌다 · 추측 0건):
  · `GET /api/account/license` 는 `usage.backtest_used_30d` 를 세어 준다
    (`account.py:243` · `UserActivityEvent.event_type == "backtest_run"` · 30일).
  · 그 칸을 **두 기기가 이미 그린다** — 폰 `app/my-license.tsx:239`
    (「백테스트 (최근 30일) 0회 / 10회」 + 막대) · PC `lib/myLicenseView.ts:86`.
  · ★그런데 `"backtest_run"` 을 적는 곳이 서버 전체에 **0곳**이었다★ — 읽는 자리
    하나뿐이었다. 그래서 그 수는 고객이 몇 번 돌려도 영원히 0 이고, 한도가 10회라고
    적힌 무료체험 고객은 **몇 번 남았는지 알 자리가 0곳**이었다.
  · 형제 칸 `ai_used_30d` 는 `ai_copilot.py:198` 이 진작 적고 있었다. 한쪽만 죽어 있었다.

이 파일이 못 박는 계약:
  ① 이름이 **읽는 쪽과 한 글자도 다르지 않다**(표를 베껴 적지 않고 소스를 훑어 잰다).
  ② 인증이 있는 백테스트 경로 셋이 **전부** 한 회를 적는다
     (`/api/backtest/simulate` · `/api/backtest/strategy/{id}` · `/api/crypto/backtest`).
  ③ ★§178 — 안 돌아간 회차는 세지 않는다★ 캔들이 모자라 `insufficient_data` 로 끝난
     회차 · 국내 선물·옵션으로 나가기 전에 걸린 회차 · 400 으로 끊긴 회차는 **0회**다.
  ④ 고객이 잃는 것이 0건이다 — 기록이 터져도 백테스트 **결과는 그대로 나간다**.
  ⑤ 고객 「📜 내 기록」에 영문 `backtest_run` 이 그대로 찍히지 않는다.
"""
import io
import os
import re

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.services.backtest_usage import (
    BACKTEST_RUN_EVENT, backtest_run_feature, record_backtest_run,
)
from tests.test_backtest import candles_from_closes, uptrend

_BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _src(rel: str) -> str:
    return io.open(os.path.join(_BACKEND_ROOT, rel), encoding="utf-8").read()


# ── ① 이름이 읽는 쪽과 같은가(표를 베껴 적지 않는다) ──────────────────────────
class TestNameMatchesTheReader:
    def test_license_route_counts_exactly_this_event_name(self):
        """`account.py` 가 세는 문자열을 **소스에서 찾아** 견준다."""
        src = _src("app/api/routes/account.py")
        names = set(re.findall(r'UserActivityEvent\.event_type == "([^"]+)"', src))
        assert BACKTEST_RUN_EVENT in names, (
            f"라이선스 응답이 세는 이름들={sorted(names)} · 적는 이름={BACKTEST_RUN_EVENT}"
        )

    def test_license_route_counts_it_into_the_backtest_field(self):
        """그 이름을 센 값이 **`backtest_used_30d` 칸으로** 실려 나가는가.

        ★칸을 이어 주는 변수 이름을 소스에서 찾아 잰다★ 「어딘가에서 세긴 한다」로는
        모자란다 — 다른 칸에 실리면 고객 화면은 한 픽셀도 안 바뀐다.
        """
        src = _src("app/api/routes/account.py")
        head = src.index('"%s"' % BACKTEST_RUN_EVENT)
        # 그 앞에서 가장 가까운 「변수 = (」 줄 — 센 값을 담는 그릇이다.
        counted_var = None
        for line in reversed(src[:head].split(chr(10))):
            t = line.strip()
            if t.endswith("= ("):
                counted_var = t.split("=")[0].strip()
                break
        assert counted_var, "`backtest_run` 을 세어 변수에 담는 자리를 못 찾았다"
        # 그 그릇이 **`backtest_used_30d` 칸과 같은 줄**에 있어야 화면이 바뀐다.
        carried = [l for l in src.split(chr(10))
                   if "backtest_used_30d" in l and counted_var in l]
        assert carried, f"`{counted_var}` 가 `backtest_used_30d` 칸으로 안 실린다"

    def test_both_devices_draw_that_field(self):
        """★고객 화면이 이 수를 정말 그리는가★ 두 기기 소스를 **직접 열어** 잰다."""
        ws = os.path.dirname(_BACKEND_ROOT)
        phone = io.open(os.path.join(ws, "alpha-mobile", "app", "my-license.tsx"),
                        encoding="utf-8").read()
        pc = io.open(os.path.join(ws, "alpha-desktop", "src", "lib", "myLicenseView.ts"),
                     encoding="utf-8").read()
        assert "backtest_used_30d" in phone
        assert "backtest_used_30d" in pc


# ── feature 한 줄 ────────────────────────────────────────────────────────────
class TestFeatureText:
    def test_route_and_symbol(self):
        assert backtest_run_feature("backtest.simulate", "005930") == "backtest.simulate · 005930"

    def test_route_only_when_symbol_unknown(self):
        assert backtest_run_feature("backtest.simulate") == "backtest.simulate"
        assert backtest_run_feature("backtest.simulate", "  ") == "backtest.simulate"

    def test_never_exceeds_the_column(self):
        """`feature` 는 `String(80)` 이다 — 넘기면 DB 가 거부하거나 잘린다."""
        assert len(backtest_run_feature("x" * 200, "y" * 200)) == 80


# ── ②③ 세 경로가 무엇을 세고 무엇을 안 세는가 ────────────────────────────────
@pytest.fixture
def spy(monkeypatch):
    """`record_activity` 를 가로챈다 — 실제 DB 쓰기를 기다리지 않고 «부르는가» 만 잰다."""
    calls = []

    def fake(db, user_id, event_type, feature="", metadata=None, request=None):
        calls.append({"user_id": user_id, "event_type": event_type,
                      "feature": feature, "metadata": metadata})
        return None

    import app.services.user_activity as ua
    monkeypatch.setattr(ua, "record_activity", fake)
    return calls


@pytest.fixture
def sim_client():
    from app.api.routes.backtest_engine import router
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


@pytest.fixture
def coin_client():
    from app.api.routes.crypto_backtest import router
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


def _serve(monkeypatch, candles):
    import app.api.routes.backtest_engine as route_mod

    async def fake_fetch(req, days):
        return candles

    monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)


def _sim(client, **over):
    body = {
        "symbol": "BTC",
        "asset_class": "crypto",
        "rule": {"type": "strategy", "entry": {"type": "market"},
                 "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
    }
    body.update(over)
    return client.post("/api/backtest/simulate", json=body)


#: 라우터가 `prefix="/api/crypto/backtest"` + 경로 `""` 로 붙은 자리다.
_COIN_PATH = "/api/crypto/backtest"


def _bt(calls):
    return [c for c in calls if c["event_type"] == BACKTEST_RUN_EVENT]


class TestSimulateCountsOnce:
    def test_a_run_that_produced_results_counts_one(self, sim_client, monkeypatch, spy):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        r = _sim(sim_client, symbol="005930", asset_class="stock")
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "ok"
        assert len(_bt(spy)) == 1
        one = _bt(spy)[0]
        assert one["user_id"] == 1
        assert one["feature"] == "backtest.simulate · 005930"
        assert (one["metadata"] or {}).get("asset_class") == "stock"

    def test_insufficient_data_counts_zero(self, sim_client, monkeypatch, spy):
        """★고객이 결과를 못 받은 회차를 한도에서 깎지 않는다(§178)★ (MIN_BARS=30)"""
        _serve(monkeypatch, candles_from_closes(uptrend(5)))
        r = _sim(sim_client)
        assert r.status_code == 200
        assert r.json()["status"] == "insufficient_data"
        assert _bt(spy) == []

    def test_candle_fetch_failure_counts_zero(self, sim_client, monkeypatch, spy):
        import app.api.routes.backtest_engine as route_mod

        async def boom(req, days):
            raise RuntimeError("시세 출처가 답하지 않음")

        monkeypatch.setattr(route_mod, "_fetch_candles", boom)
        assert _sim(sim_client).status_code == 200
        assert _bt(spy) == []

    def test_kr_derivative_block_counts_zero(self, sim_client, monkeypatch, spy):
        """나가기 전에 걸러지는 갈래 — 엔진이 아예 안 돈다."""
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        r = _sim(sim_client, symbol="101S3000", asset_class="kr_futures")
        assert r.status_code == 200
        assert r.json()["status"] == "insufficient_data"
        assert _bt(spy) == []

    def test_bad_request_counts_zero(self, sim_client, monkeypatch, spy):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        assert _sim(sim_client, symbol="").status_code == 400
        assert _sim(sim_client, rule={"type": "nonsense"}).status_code == 400
        assert _bt(spy) == []


class TestSavedStrategyCountsOnce:
    def test_saved_strategy_run_counts_one(self, sim_client, monkeypatch, spy):
        from app.models.models import ScheduledStrategy

        s = ScheduledStrategy()
        s.id = 77
        s.user_id = 1
        s.symbol = "AAPL"
        s.symbol_name = "애플"
        s.asset_class = "us_stock"
        s.entry_condition_type = "market"
        s.entry_value = 0.0
        s.take_profit_pct = 1.0
        s.stop_loss_pct = 50.0
        s.dca_max_tiers = 1
        s.dca_drop_pct = 0.0

        class _Q:
            def filter(self, *a, **k):
                return self

            def first(self):
                return s

        class _DB:
            def query(self, *a, **k):
                return _Q()

        from app.db.database import get_db
        sim_client.app.dependency_overrides[get_db] = lambda: _DB()
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        try:
            r = sim_client.get("/api/backtest/strategy/77?months=6")
            assert r.status_code == 200, r.text
            assert r.json()["status"] == "ok"
            assert len(_bt(spy)) == 1
            assert _bt(spy)[0]["feature"] == "backtest.strategy · AAPL"
            assert (_bt(spy)[0]["metadata"] or {}).get("strategy_id") == 77
        finally:
            sim_client.app.dependency_overrides.pop(get_db, None)


class TestCoinBacktestCountsOnce:
    def test_coin_run_counts_one(self, coin_client, monkeypatch, spy):
        import app.api.routes.crypto_backtest as route_mod

        async def fake_candles(market, days):
            out = []
            for i in range(120):
                c = 100.0 + i
                out.append({"time": i, "open": c, "high": c * 1.01,
                            "low": c * 0.99, "close": c, "volume": 1000.0})
            return out

        monkeypatch.setattr(route_mod, "fetch_upbit_candles", fake_candles)
        r = coin_client.post(_COIN_PATH, json={"market": "KRW-BTC", "strategy_type": "dca",
                                              "period_days": 90, "initial_capital": 10_000_000})
        assert r.status_code == 200, r.text
        assert len(_bt(spy)) == 1
        assert _bt(spy)[0]["feature"] == "crypto.backtest · KRW-BTC"

    def test_rejected_request_counts_zero(self, coin_client, spy):
        r = coin_client.post(_COIN_PATH, json={"market": "KRW-BTC", "strategy_type": "dca",
                                              "period_days": 3, "initial_capital": 10_000_000})
        assert r.status_code == 400
        assert _bt(spy) == []


# ── ④ 고객이 잃는 것 0건 ─────────────────────────────────────────────────────
class TestRecordingNeverCostsTheCustomer:
    def test_result_still_returns_when_recording_explodes(self, sim_client, monkeypatch):
        import app.services.user_activity as ua

        def boom(*a, **k):
            raise RuntimeError("DB 가 죽었다")

        monkeypatch.setattr(ua, "record_activity", boom)
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        r = _sim(sim_client)
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "ok"

    def test_helper_itself_swallows(self):
        record_backtest_run(None, 1, route="backtest.simulate", symbol="BTC")


# ── ⑤ 고객 「📜 내 기록」에 영문이 그대로 찍히지 않는다 ───────────────────────
class TestCustomerReadableLabel:
    def test_label_is_korean(self):
        from app.services.audit_service import _event_title
        title = _event_title(BACKTEST_RUN_EVENT, "", {})
        assert title != BACKTEST_RUN_EVENT
        assert "백테스트" in title
