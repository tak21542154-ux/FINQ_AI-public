"""해외 상장목록 조달에 예산이 있는가 — «영영 기다림» 과 «영영 준비 중» 을 막는 자리.

★시험은 구현이 아니라 «고객이 기다리는 시간» 을 잰다★ 「예산 함수를 불렀는가」를
재면 구현이 바뀔 때 시험이 같이 거짓말한다. 멎은 조달을 실제로 걸어 두고 예산 안에
답이 오는지, 그리고 그 뒤에 **다시 받아지는지**를 본다.
"""
from __future__ import annotations

import threading
import time

import pytest

from app.services import us_stock_search as us


def _drain(limit: float = 20.0) -> None:
    """도는 조달이 끝나기를 기다린다.

    ★배경 스레드를 남기면 다음 시험이 빈손으로 끝난다★ 조달 풀은 스레드 하나라,
    앞 시험의 조달이 아직 매달려 있으면 다음 시험이 띄운 조달은 **큐에서 대기만**
    한다. 게다가 늦게 끝난 조달이 `_cache` 를 뒤늦게 써서 다음 시험을 오염시킨다.
    """
    fut = us._fetch_inflight
    if fut is None:
        return
    try:
        fut.result(timeout=limit)
    except Exception:  # noqa: BLE001 — 조달이 무엇을 냈든 여기선 «끝났다» 만 본다
        pass


@pytest.fixture(autouse=True)
def clean_module():
    """앞 시험이 남긴 캐시·조달을 물려받지 않는다."""
    def _reset():
        us._cache = None
        us._cache_ttl_sec = us.LISTING_TTL_SEC
        us._last_load_failed = False
        us._missing_markets = ()
        us._partial_retry_at = 0.0
        us._fetch_inflight = None
    _drain()
    _reset()
    yield
    _drain()
    _reset()


class _HungFetch:
    """답을 멈춘 상장목록 출처. ★픽스처가 놓아 준다★ 배경 스레드를 남기면 다음
    시험 파일이 빈손으로 끝난다(`sleep` 으로 붙들지 않는 이유다)."""

    def __init__(self, rows=None):
        self.started = threading.Event()
        self.release = threading.Event()
        self.calls = 0
        self.rows = rows if rows is not None else [("AAPL", "Apple Inc.", "NAS")]

    def __call__(self):
        self.calls += 1
        self.started.set()
        self.release.wait(20)
        us._cache = (time.time(), list(self.rows))
        us._cache_ttl_sec = us.LISTING_TTL_SEC
        return list(self.rows)


@pytest.fixture
def hung(monkeypatch):
    h = _HungFetch()
    monkeypatch.setattr(us, "_fetch_listing", h)
    try:
        yield h
    finally:
        h.release.set()
        _drain()                             # 놓아 준 조달이 실제로 끝난 뒤에 나간다


class TestBudget:
    def test_stalled_listing_answers_within_budget(self, monkeypatch, hung):
        """★고객이 겪던 일★ 상장목록 출처가 멎으면 이 요청이 영영 기다렸다.

        `/public/top-markets?market=us_stock` 은 **동기 라우트**에서 이 함수를
        그 자리에서 부른다 — 멎으면 그 워커가 통째로 묶인다.
        """
        monkeypatch.setattr(us, "LISTING_BUDGET_SEC", 0.5)
        t0 = time.time()
        assert us._load_listing() == []          # 지어내지 않는다 — 빈 목록이다
        assert time.time() - t0 < 5              # 예산 안에 돌아왔다

    def test_abandoned_fetch_still_fills_the_cache(self, monkeypatch, hung):
        """포기한 회에도 조달은 마저 돌아야 한다 — 아니면 검색이 영영 안 된다."""
        monkeypatch.setattr(us, "LISTING_BUDGET_SEC", 0.5)
        assert us._load_listing() == []
        hung.release.set()                       # 느린 출처가 마침내 답했다
        for _ in range(100):
            if us._cached_rows():
                break
            time.sleep(0.05)
        assert us._cached_rows(), "포기한 요청이 조달까지 버렸다"
        assert us.search("AAPL")["items"][0]["code"] == "AAPL"

    def test_stalled_source_does_not_multiply_calls(self, monkeypatch, hung):
        """포기한 요청이 쌓여도 외부를 그 수만큼 두드리지 않는다."""
        monkeypatch.setattr(us, "LISTING_BUDGET_SEC", 0.3)
        for _ in range(3):
            assert us._load_listing() == []
        assert hung.calls == 1

    def test_search_recovers_after_a_stalled_fetch_ends(self, monkeypatch):
        """★영영 «준비 중» 에 갇히지 않는다★ 종전에는 멎은 조달이 락을 붙들면
        `warm_up()` 이 늘 「이미 누가 받고 있다」로 돌아가 다시 받지 못했다."""
        first = _HungFetch(rows=[])
        monkeypatch.setattr(us, "_fetch_listing", first)
        monkeypatch.setattr(us, "LISTING_BUDGET_SEC", 0.3)
        assert us._load_listing() == []
        first.release.set()
        _drain()                                  # 멎었던 조달이 끝나기를 기다린다

        second = _HungFetch()                     # 출처가 나았다
        monkeypatch.setattr(us, "_fetch_listing", second)
        second.release.set()
        assert us._load_listing(), "출처가 나았는데 다시 받지 못했다"

    def test_zero_budget_keeps_the_old_behaviour(self, monkeypatch):
        """손잡이를 0 으로 두면 종전대로 그 자리에서 끝까지 기다린다."""
        monkeypatch.setattr(us, "LISTING_BUDGET_SEC", 0)
        monkeypatch.setattr(us, "_fetch_listing",
                            lambda: [("BAC", "Bank of America", "NYS")])
        assert us._load_listing() == [("BAC", "Bank of America", "NYS")]

    def test_fresh_cache_never_touches_the_fetcher(self, monkeypatch):
        """캐시가 신선하면 조달을 띄우지 않는다 — 종전 그대로다."""
        us._cache = (time.time(), [("TSLA", "Tesla, Inc.", "NAS")])
        monkeypatch.setattr(us, "_fetch_listing",
                            lambda: pytest.fail("신선한 캐시인데 받으러 갔다"))
        assert us._load_listing() == [("TSLA", "Tesla, Inc.", "NAS")]


class TestWarmUp:
    def test_warm_up_does_not_block_the_caller(self, monkeypatch, hung):
        """검색 화면은 기다리지 않는다 — 받기 시작했다는 사실만 즉시 돌려준다."""
        t0 = time.time()
        assert us.warm_up() is True
        assert time.time() - t0 < 2
        assert hung.started.wait(5)

    def test_warm_up_is_quiet_when_cache_is_fresh(self, monkeypatch):
        us._cache = (time.time(), [("AAPL", "Apple Inc.", "NAS")])
        monkeypatch.setattr(us, "_fetch_listing",
                            lambda: pytest.fail("캐시가 있는데 받으러 갔다"))
        assert us.warm_up() is False
