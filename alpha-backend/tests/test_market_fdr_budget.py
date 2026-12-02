"""시세(FDR) 호출의 «벽시계 예산» — 멎은 상대가 백엔드를 붙잡지 못하게 한다.

★지어낸 문제가 아니다★ 2시간마다 도는 백엔드 전수(`FINQ_FullSuite_2h`)가
2026-09-20 04:38 에 `test_market.py::test_orderbook_levels_real_or_empty` 에서
「+++ Timeout +++」 로 죽었다(`.ai-team/.full-suite-last.log`). 스택의 마지막 우리
코드는 `GET /api/market/orderbook/005930` 이고 그 아래는 `requests` → SSL 연결이며,
이 라우터에서 `requests` 를 타는 것은 FDR 하나뿐인데 **타임아웃이 없었다.**

여기서 재는 것은 셋이다.
 ⑴ 예산을 넘긴 호출은 **예산 안에** 예외로 돌아온다(영영 붙잡지 않는다).
 ⑵ 그 예외를 만난 라우트는 **이미 있던 정직한 길**로 간다 — 가짜 값을 만들지 않는다.
 ⑶ 부르는 세 곳이 정말 이 예산을 지나간다(한 곳이라도 빠지면 그 길만 다시 멎는다).
"""
import threading
import time

import pytest
from fastapi.testclient import TestClient

from app.api.routes import market


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    app.dependency_overrides[get_current_user] = lambda: mock_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def _clear_market_cache():
    """30초 캐시가 앞 시험의 성공값을 물려주지 못하게 한다."""
    market._cache.clear()
    yield
    market._cache.clear()


class _StuckFdr:
    """DataReader 가 «안 돌아오는» FDR. 실제 망을 타지 않는다.

    ★시험이 끝나면 반드시 놓아 준다★ 예산을 넘긴 호출은 실제 운영에서도 배경에
    남아 마저 도는데(그것이 이 안전장치의 값이다 — 스레드풀을 묶어 가둔다),
    시험판에서 그대로 두면 **다음 시험 파일이 그 풀을 기다리다 빈손으로** 끝난다.
    실제로 그렇게 됐다(`test_market_bridge_proxy` 둘이 합쳐 돌 때만 깨졌다).
    그래서 붙잡는 동안은 `Event` 를 기다리고, 픽스처가 끝나며 놓아 준다.
    """

    def __init__(self):
        self.calls = 0
        self.released = threading.Event()

    def DataReader(self, *args, **kwargs):  # noqa: N802 — FDR 의 이름 그대로
        self.calls += 1
        # 예산(초 단위)보다 훨씬 긴 상한 — 시험이 안 놓아 주는 사고에도 영영 안 남는다.
        self.released.wait(timeout=30.0)
        raise RuntimeError("시세 조회 실패(시험용 — 이 값은 어디에도 안 쓰인다)")

    def release(self):
        self.released.set()


@pytest.fixture
def stuck_fdr(monkeypatch):
    """멎은 FDR 를 끼우고, 시험이 끝나면 풀을 되돌려 준다."""
    stuck = _StuckFdr()
    monkeypatch.setattr(market, "_fdr", lambda: stuck)
    monkeypatch.setattr(market, "FDR_TIMEOUT_SEC", 0.5)
    yield stuck
    stuck.release()
    # 배경 스레드가 실제로 빠져나갈 틈을 준다(풀 크기는 4다).
    for _ in range(100):
        if stuck.released.is_set():
            break
        time.sleep(0.01)
    time.sleep(0.05)


# ── ⑴ 예산 자체 ──────────────────────────────────────────────────────────────

class TestFdrBudget:
    def test_fast_producer_returns_value(self):
        assert market._with_fdr_budget(lambda: 42, timeout=5) == 42

    def test_slow_producer_raises_within_budget(self):
        # 붙잡아 두되 시험이 끝나며 놓아 준다 — 배경 스레드를 남기지 않는다.
        release = threading.Event()
        began = time.monotonic()
        try:
            with pytest.raises(TimeoutError):
                market._with_fdr_budget(lambda: release.wait(timeout=30), timeout=0.3)
            # 예산의 몇 배가 아니라 «예산 안팎» 에 돌아와야 한다.
            assert time.monotonic() - began < 5.0
        finally:
            release.set()

    def test_producer_exception_is_not_swallowed(self):
        """예산 안에 «실패» 한 것은 실패 그대로 올라와야 한다 — 사유를 잃지 않는다."""
        with pytest.raises(ValueError):
            market._with_fdr_budget(lambda: (_ for _ in ()).throw(ValueError("nope")),
                                    timeout=5)

    def test_zero_budget_runs_inline(self):
        """`MARKET_FDR_TIMEOUT_SEC=0` 은 안전장치를 끄는 손잡이다(종전 동작)."""
        assert market._with_fdr_budget(lambda: "inline", timeout=0) == "inline"


# ── ⑵ 멎은 FDR 를 만난 라우트가 실제로 하는 일 ───────────────────────────────

class TestRoutesSurviveStuckFdr:
    def test_orderbook_answers_instead_of_hanging(self, client, monkeypatch, stuck_fdr):
        """현재가를 못 얻으면 503 — 영영 도는 대신 «모른다» 고 답한다(§178)."""
        stuck = stuck_fdr
        monkeypatch.setattr(market, "_bridge_get", lambda *a, **k: None)
        # KIS 호가 갈래도 망을 타지 않게 막는다(이 시험이 재는 것은 FDR 예산이다).
        monkeypatch.setattr(
            "app.adapters.hantu_broker.fetch_orderbook",
            lambda symbol: {"asks": [], "bids": [], "available": False, "notice": None},
        )
        began = time.monotonic()
        resp = client.get("/api/market/orderbook/005930")
        elapsed = time.monotonic() - began
        assert elapsed < 10.0, f"예산이 안 걸렸다: {elapsed:.1f}s"
        assert resp.status_code == 503
        assert stuck.calls == 1

    def test_chart_returns_empty_instead_of_hanging(self, client, monkeypatch, stuck_fdr):
        """차트는 이미 «빈 배열» 이라는 정직한 길을 갖고 있다 — 그리로 간다."""
        monkeypatch.setattr(market, "_bridge_get", lambda *a, **k: None)
        began = time.monotonic()
        resp = client.get("/api/market/chart/005930?period=1M")
        elapsed = time.monotonic() - began
        assert elapsed < 10.0, f"예산이 안 걸렸다: {elapsed:.1f}s"
        assert resp.status_code == 200
        assert resp.json() == []

    def test_indices_falls_back_or_503_instead_of_hanging(self, client, monkeypatch, stuck_fdr):
        """지수는 마지막 정규장 종가 스냅샷 또는 503 — 어느 쪽이든 «답한다»."""
        monkeypatch.setattr(market, "_last_good_indices", None)
        began = time.monotonic()
        resp = client.get("/api/market/indices")
        elapsed = time.monotonic() - began
        assert elapsed < 10.0, f"예산이 안 걸렸다: {elapsed:.1f}s"
        assert resp.status_code == 503


# ── ⑶ 부르는 곳이 빠지지 않았는가 ────────────────────────────────────────────

class TestEveryFdrCallSiteIsGuarded:
    """★소스를 읽는다★ 한 곳이 예산 밖으로 빠져도 위 시험들은 통과한다
    (그 길만 조용히 다시 멎는다). 그래서 자리 수를 여기서 센다.

    이 라우터의 다른 망 호출은 이미 제 시간표를 갖고 있다 —
    `_bridge_get` 은 `BRIDGE_TIMEOUT_SEC`, 네이버 두 곳은 `requests.get(..., timeout=8)`,
    분봉은 `hantu_broker`(httpx `timeout=10.0`). 타임아웃이 없던 것은 FDR 하나였다.
    """

    @staticmethod
    def _source_lines():
        import inspect

        return [ln for ln in inspect.getsource(market).splitlines()
                if not ln.lstrip().startswith("#")]

    def test_fdr_is_used_in_exactly_three_places(self):
        """`_fdr()` 를 부르는 자리가 늘면 이 시험이 먼저 깨진다 — 예산을 같이 태우라는 뜻이다."""
        lines = self._source_lines()
        sites = [ln for ln in lines if "_fdr()" in ln and "def _fdr" not in ln]
        assert len(sites) == 3, f"`_fdr()` 호출부가 셋이 아니다: {sites}"

    def test_three_fdr_cache_sites_go_through_budget(self):
        lines = self._source_lines()
        wanted = ('_cached("indices"', '_cached(f"px:{code}"', '_cached(f"chart:{code}:{period}"')
        for key in wanted:
            hits = [ln for ln in lines if key in ln]
            assert len(hits) == 1, f"호출부를 못 찾았다(또는 둘이다): {key} → {hits}"
            assert "_with_fdr_budget" in hits[0], f"예산 밖으로 빠진 호출부: {hits[0].strip()}"

    def test_network_calls_outside_fdr_carry_their_own_timeout(self):
        """네이버 직접 호출 둘은 제 타임아웃을 들고 있어야 한다(여기가 다음 구멍이 될 자리다)."""
        lines = self._source_lines()
        gets = [ln for ln in lines if "requests.get(" in ln]
        assert gets, "네이버 호출부가 사라졌다 — 이 시험을 다시 보라"
        for ln in gets:
            assert "timeout=" in ln, f"타임아웃 없는 망 호출: {ln.strip()}"
