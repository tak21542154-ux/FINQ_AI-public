"""국내 상장목록 조달에 «벽시계 예산» 이 있는가.

★지어낸 문제가 아니다★ `app/services/kr_stock_search.py:_load_listing` 의
`fdr.StockListing("KRX")` 에는 타임아웃이 한 곳도 없었다(BACKLOG `ᶠᵈʳ-c¹ᵈ`).
그 길을 타는 고객 화면은 —

  · `GET /api/paper/search`        (모의투자 종목 검색 · 로그인 고객)
  · `GET /public/top-markets`      (랜딩 거래대금 상위)
  · `GET /public/candles/...`      (종목명 조회)
  · 백테스트 결과의 종목명 · 관심규칙의 시장 이름

— 시세 출처가 답을 멈추면 **영영 기다렸다.**

★시험이 재는 것은 구현이 아니라 «고객이 기다리는 시간» 이다★
「`with_fdr_budget` 을 불렀는가」를 재면 구현이 바뀔 때 시험이 같이 거짓말한다.
느린 조달을 실제로 걸어 두고 **예산 안에 답이 오는지**를 본다.
"""
from __future__ import annotations

import sys
import threading
import time
import types

import pytest

from app.services import kr_stock_search as ks


def _stalling_fdr(release: threading.Event, calls: list, rows=None):
    """`release` 가 켜질 때까지 답하지 않는 가짜 FDR. 부른 횟수를 `calls` 에 쌓는다."""
    import pandas as pd

    df = pd.DataFrame(rows or {
        "Code": ["005930"], "Name": ["삼성전자"],
        "Market": ["KOSPI"], "Marcap": [500], "Dept": [""], "Amount": [1000],
    })

    def _listing(*a, **k):
        calls.append(time.time())
        release.wait(30)
        return df

    mod = types.ModuleType("FinanceDataReader")
    mod.StockListing = _listing
    return mod


@pytest.fixture(autouse=True)
def _clean_module_state(monkeypatch):
    """모듈 전역(캐시·진행 중 조달)을 회마다 비운다 — 시험끼리 새지 않게."""
    ks._cache = None
    ks._amounts = {}
    ks._fetch_inflight = None
    monkeypatch.setattr(ks, "LISTING_BUDGET_SEC", 1.0)
    yield
    ks._cache = None
    ks._amounts = {}
    ks._fetch_inflight = None


class TestBudget:
    def test_search_answers_within_budget_when_source_stalls(self, monkeypatch):
        """★이것이 이 조각의 전부다★ 시세 출처가 멎어도 고객은 예산 안에 답을 받는다."""
        release = threading.Event()
        monkeypatch.setitem(sys.modules, "FinanceDataReader",
                            _stalling_fdr(release, []))
        t0 = time.time()
        try:
            out = ks.search("삼성")
            waited = time.time() - t0
        finally:
            release.set()

        assert waited < 5.0, f"예산(1초)을 두고 {waited:.1f}초를 기다렸다"
        assert out["available"] is False
        assert out["items"] == []

    def test_reason_is_the_one_that_already_existed(self, monkeypatch):
        """★새 사유를 짓지 않는다(§178)★ 못 받은 것은 종전과 같은 한 가지 사실이다."""
        release = threading.Event()
        monkeypatch.setitem(sys.modules, "FinanceDataReader",
                            _stalling_fdr(release, []))
        try:
            out = ks.search("삼성")
        finally:
            release.set()
        assert "가져오지 못해" in out["reason"]
        assert "잠시 후" in out["reason"]

    def test_giving_up_still_fills_the_cache(self, monkeypatch):
        """★헛수고가 아니다★ 포기한 뒤에도 조달은 마저 돌아 캐시를 채운다."""
        release = threading.Event()
        monkeypatch.setitem(sys.modules, "FinanceDataReader",
                            _stalling_fdr(release, []))
        assert ks.search("삼성")["available"] is False   # 예산 초과로 포기
        release.set()

        for _ in range(100):                              # 배경 조달이 끝나기를 기다린다
            if ks._cache:
                break
            time.sleep(0.05)
        assert ks._cache, "포기한 뒤 조달이 캐시를 안 채웠다"

        out = ks.search("삼성")                           # 다음 검색은 바로 나온다
        assert out["available"] is True
        assert [i["code"] for i in out["items"]] == ["005930"]

    def test_pile_of_give_ups_calls_krx_once(self, monkeypatch):
        """★멎은 출처를 요청 수만큼 다시 부르지 않는다★ 조달은 한 번에 하나다."""
        release = threading.Event()
        calls: list = []
        monkeypatch.setitem(sys.modules, "FinanceDataReader",
                            _stalling_fdr(release, calls))
        outs: list = []
        threads = [threading.Thread(target=lambda: outs.append(ks.search("삼성")))
                   for _ in range(5)]
        try:
            for t in threads:
                t.start()
            for t in threads:
                t.join(10)
        finally:
            release.set()

        assert len(outs) == 5, "포기하지 못하고 매달린 요청이 있다"
        assert all(o["available"] is False for o in outs)
        assert len(calls) == 1, f"KRX 를 {len(calls)}번 불렀다 — 한 번이어야 한다"

    def test_budget_zero_keeps_the_old_behaviour(self, monkeypatch):
        """손잡이를 0 으로 두면 종전대로 그 자리에서 끝까지 기다린다."""
        monkeypatch.setattr(ks, "LISTING_BUDGET_SEC", 0.0)
        import pandas as pd
        df = pd.DataFrame({"Code": ["005930"], "Name": ["삼성전자"],
                           "Market": ["KOSPI"], "Marcap": [500]})
        mod = types.ModuleType("FinanceDataReader")
        mod.StockListing = lambda *a, **k: df
        monkeypatch.setitem(sys.modules, "FinanceDataReader", mod)
        assert ks.search("삼성")["available"] is True


class TestOtherDoorsIntoTheSameListing:
    """검색만이 그 길이 아니다 — 같은 조달을 타는 나머지도 예산 안에 답해야 한다."""

    def test_top_by_amount_gives_up_within_budget(self, monkeypatch):
        release = threading.Event()
        monkeypatch.setitem(sys.modules, "FinanceDataReader",
                            _stalling_fdr(release, []))
        t0 = time.time()
        try:
            out = ks.top_by_amount(20)
            waited = time.time() - t0
        finally:
            release.set()
        assert waited < 5.0, f"{waited:.1f}초를 기다렸다"
        assert out == []          # 랜딩은 이 빈 목록을 503 '준비 중' 으로 말한다

    def test_resolve_name_gives_up_within_budget(self, monkeypatch):
        release = threading.Event()
        monkeypatch.setitem(sys.modules, "FinanceDataReader",
                            _stalling_fdr(release, []))
        t0 = time.time()
        try:
            got = ks.resolve_name("005930")
            waited = time.time() - t0
        finally:
            release.set()
        assert waited < 5.0, f"{waited:.1f}초를 기다렸다"
        assert got is None        # 이름을 지어내지 않는다 — 코드만 보여 준다
