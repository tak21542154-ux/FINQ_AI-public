"""test_backtest_shortfall_action.py — 봉이 모자랄 때 '무엇을 하면 되는지' 를 말하는가

배경(실측 2026-08-28, `run_simulation` 직접 호출):
  · stock/999999      → "캔들 부족: 0봉(최소 30봉 필요). 가짜 수익을 생성하지 않습니다(§178)."
  · us_stock/ZZZZQQ   → 같은 문장
  · crypto/ZZZNOPE    → 같은 문장
  · stock/005930 을 2026-08-01~08-06 창으로 → bars=4, 같은 문장
  네 갈래가 **전부 같은 문장**이었다. 정직하지만 고객이 다음에 무엇을 해야 할지
  알 수 없었다 — 오타인지, 기간이 좁은 건지, 소스가 죽은 건지 구분이 안 됐다.

이 파일이 못 박는 계약:
  ① 소스가 던졌을 때  → "종목 문제가 아니다 · 잠시 뒤 다시" (코드를 고치라고 하지 않는다)
  ② 봉이 0개일 때     → "코드 확인 · 상장폐지/거래정지일 수 있다"
  ③ 기간창이 좁을 때  → "기간을 넓혀라 · 종목 문제가 아니다"
  ④ 이력이 짧을 때    → "이력이 쌓인 뒤 · 다른 종목"
  ⑤ ★막는 쪽으로 넘기지 않는다★ 봉이 충분하면 응답이 한 글자도 안 바뀐다.
  ⑥ ★국내 선물·옵션 가드와 조건식 워밍업 사유는 그대로 둔다★ 그쪽이 더 구체적이다.

§178: 숫자는 한 값도 바꾸지 않는다 — 사유 문장만 갈래를 나눈다.
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.services.backtest import engine as bt
from tests.test_backtest import candles_from_closes, uptrend


@pytest.fixture
def sim_client():
    from app.api.routes.backtest_engine import router
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


def _post(client, **over):
    body = {
        "symbol": "005930",
        "asset_class": "stock",
        "rule": {"type": "strategy", "entry": {"type": "market"},
                 "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
    }
    body.update(over)
    r = client.post("/api/backtest/simulate", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _serve(monkeypatch, candles):
    import app.api.routes.backtest_engine as route_mod

    async def fake_fetch(req, days):
        return candles

    monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)


def _boom(monkeypatch, exc=None):
    import app.api.routes.backtest_engine as route_mod
    err = exc or RuntimeError("소스 다운")

    async def fake_fetch(req, days):
        raise err

    monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)


# ── ① 시세 소스가 던졌을 때 ───────────────────────────────────────────────────
class TestSourceFailure:
    def test_says_not_the_symbols_fault(self, sim_client, monkeypatch):
        _boom(monkeypatch)
        body = _post(sim_client)
        assert body["status"] == "insufficient_data"
        assert "종목 문제가 아니니" in body["reason"]

    def test_tells_customer_to_retry_later(self, sim_client, monkeypatch):
        _boom(monkeypatch)
        assert "잠시 뒤 다시" in _post(sim_client)["reason"]

    def test_does_not_tell_customer_to_fix_the_code(self, sim_client, monkeypatch):
        """소스 문제인데 '오타를 확인하라' 고 하면 멀쩡한 코드를 계속 고쳐 넣는다."""
        _boom(monkeypatch)
        assert "오타" not in _post(sim_client)["reason"]

    def test_no_bare_engine_sentence_left(self, sim_client, monkeypatch):
        _boom(monkeypatch)
        assert "캔들 부족:" not in _post(sim_client)["reason"]

    def test_numbers_are_still_zero(self, sim_client, monkeypatch):
        """§178 — 사유만 바뀐다. 숫자를 만들어 넣지 않는다."""
        _boom(monkeypatch)
        body = _post(sim_client)
        assert body["trades"] == []
        assert body["trade_count"] == 0
        assert body["total_return_pct"] == 0.0

    def test_timeout_still_504(self, sim_client, monkeypatch):
        """타임아웃은 예전처럼 504 다 — 200 으로 삼키지 않는다."""
        import asyncio
        import app.api.routes.backtest_engine as route_mod

        async def slow_fetch(req, days):
            raise asyncio.TimeoutError()

        monkeypatch.setattr(route_mod, "_fetch_candles", slow_fetch)
        r = sim_client.post("/api/backtest/simulate", json={
            "symbol": "005930", "asset_class": "stock",
            "rule": {"type": "strategy", "entry": {"type": "market"}},
        })
        assert r.status_code == 504


# ── ② 봉이 한 건도 없을 때 ────────────────────────────────────────────────────
class TestZeroCandles:
    def test_names_the_symbol(self, sim_client, monkeypatch):
        _serve(monkeypatch, [])
        assert "999999" in _post(sim_client, symbol="999999")["reason"]

    def test_asks_to_check_typo(self, sim_client, monkeypatch):
        _serve(monkeypatch, [])
        assert "오타" in _post(sim_client, symbol="999999")["reason"]

    def test_mentions_delisted_or_halted(self, sim_client, monkeypatch):
        _serve(monkeypatch, [])
        reason = _post(sim_client, symbol="999999")["reason"]
        assert "상장폐지" in reason and "거래정지" in reason

    def test_us_stock_says_ticker(self, sim_client, monkeypatch):
        _serve(monkeypatch, [])
        reason = _post(sim_client, symbol="ZZZZQQ", asset_class="us_stock")["reason"]
        assert "티커" in reason

    def test_crypto_says_coin_symbol(self, sim_client, monkeypatch):
        _serve(monkeypatch, [])
        reason = _post(sim_client, symbol="ZZZNOPE", asset_class="crypto")["reason"]
        assert "코인 심볼" in reason

    def test_zero_with_window_also_suggests_widening(self, sim_client, monkeypatch):
        """0봉인데 기간창까지 걸려 있으면 창 때문일 수도 있다 — 둘 다 말한다."""
        _serve(monkeypatch, [])
        reason = _post(sim_client, symbol="999999",
                       start="2026-08-01", end="2026-08-06")["reason"]
        assert "오타" in reason and "기간도 함께 넓혀" in reason

    def test_zero_without_window_does_not_blame_the_period(self, sim_client, monkeypatch):
        _serve(monkeypatch, [])
        assert "기간도 함께 넓혀" not in _post(sim_client, symbol="999999")["reason"]


# ── ③ 기간창이 좁아서 잘렸을 때 ───────────────────────────────────────────────
class TestNarrowWindow:
    def _four_bars(self, monkeypatch):
        _serve(monkeypatch, candles_from_closes([100.0, 101.0, 102.0, 103.0]))

    def test_tells_customer_to_widen(self, sim_client, monkeypatch):
        self._four_bars(monkeypatch)
        reason = _post(sim_client, start="2026-01-01", end="2026-01-05")["reason"]
        assert "기간을 넓혀" in reason

    def test_says_not_the_symbols_fault(self, sim_client, monkeypatch):
        self._four_bars(monkeypatch)
        reason = _post(sim_client, start="2026-01-01", end="2026-01-05")["reason"]
        assert "문제가 아닙니다" in reason

    def test_reports_the_actual_bar_count(self, sim_client, monkeypatch):
        self._four_bars(monkeypatch)
        reason = _post(sim_client, start="2026-01-01", end="2026-01-05")["reason"]
        assert "4개" in reason and str(bt.MIN_BARS) in reason

    def test_start_only_counts_as_window(self, sim_client, monkeypatch):
        self._four_bars(monkeypatch)
        assert "기간을 넓혀" in _post(sim_client, start="2026-01-01")["reason"]

    def test_end_only_counts_as_window(self, sim_client, monkeypatch):
        self._four_bars(monkeypatch)
        assert "기간을 넓혀" in _post(sim_client, end="2026-01-05")["reason"]


# ── ④ 종목 이력 자체가 짧을 때 ────────────────────────────────────────────────
class TestShortHistory:
    def _ten_bars(self, monkeypatch):
        _serve(monkeypatch, candles_from_closes([100.0] * 10))

    def test_says_history_is_short(self, sim_client, monkeypatch):
        self._ten_bars(monkeypatch)
        reason = _post(sim_client)["reason"]
        assert "최근 상장" in reason or "거래일이 적어" in reason

    def test_does_not_tell_customer_to_widen_the_period(self, sim_client, monkeypatch):
        """기간창을 안 걸었는데 '기간을 넓히라' 고 하면 고칠 수 없는 걸 시키는 것이다."""
        self._ten_bars(monkeypatch)
        assert "기간을 넓혀" not in _post(sim_client)["reason"]

    def test_offers_another_symbol(self, sim_client, monkeypatch):
        self._ten_bars(monkeypatch)
        assert "다른 종목" in _post(sim_client)["reason"]

    def test_reports_the_actual_bar_count(self, sim_client, monkeypatch):
        self._ten_bars(monkeypatch)
        assert "10개" in _post(sim_client)["reason"]

    def test_does_not_claim_zero_candles(self, sim_client, monkeypatch):
        self._ten_bars(monkeypatch)
        assert "한 건도 없습니다" not in _post(sim_client)["reason"]


# ── ⑤ 막는 쪽으로 넘기지 않았다 ───────────────────────────────────────────────
class TestDoesNotTouchWorkingRuns:
    def test_enough_bars_still_ok(self, sim_client, monkeypatch):
        _serve(monkeypatch, candles_from_closes(uptrend()))
        body = _post(sim_client)
        assert body["status"] == "ok"
        assert body["win_rate"] == 100.0
        assert body.get("reason") is None

    def test_enough_bars_with_window_still_ok(self, sim_client, monkeypatch):
        _serve(monkeypatch, candles_from_closes(uptrend()))
        body = _post(sim_client, start="2026-01-01", end="2026-12-31")
        assert body["status"] == "ok"
        assert body.get("reason") is None


# ── ⑥ 이미 더 구체적인 사유가 있는 자리는 건드리지 않는다 ─────────────────────
class TestMoreSpecificReasonsSurvive:
    KR_DERIV_TAIL = "은 과거 성과 미리보기를 아직 지원하지 않습니다"

    def test_kr_derivative_reason_unchanged(self, sim_client, monkeypatch):
        """국내 선물·옵션 가드는 캔들 조회 전에 끝난다 — 문장이 안 바뀐다."""
        _boom(monkeypatch, AssertionError("여기 오면 안 된다"))
        body = _post(sim_client, symbol="101W9000", asset_class="futures")
        assert self.KR_DERIV_TAIL in body["reason"]
        assert "오타" not in body["reason"]

    def test_condition_warmup_reason_unchanged(self, sim_client, monkeypatch):
        """봉은 충분한데 지표 워밍업이 모자란 경우 — 엔진 사유가 더 구체적이다."""
        _serve(monkeypatch, candles_from_closes(uptrend(n=40)))
        body = _post(sim_client, rule={
            "type": "condition",
            "rules": [{"indicator": "ma_cross", "op": "cross_up", "value": 0,
                       "params": {"fast": 5, "slow": 200}}],
        })
        assert body["status"] == "insufficient_data"
        assert body["period"]["bars"] >= bt.MIN_BARS
        assert "오타" not in body["reason"]
        assert "기간을 넓혀" not in body["reason"]
