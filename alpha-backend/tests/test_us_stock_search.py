"""해외주식 종목 검색 — 20종목만 고를 수 있던 문제.

★네트워크를 타지 않는다★ 상장목록을 monkeypatch 로 대신한다.
"""
from __future__ import annotations

import pytest

from app.services import us_stock_search as us

# (symbol, name, KIS EXCD)
FAKE = [
    ("AAPL", "Apple Inc.", "NAS"),
    ("APLE", "Apple Hospitality REIT", "NYS"),
    ("TSLA", "Tesla, Inc.", "NAS"),
    ("BAC", "Bank of America", "NYS"),
    ("BKU", "BankUnited", "NYS"),
    ("PAPL", "Pineapple Financial", "AMS"),
]


@pytest.fixture(autouse=True)
def fake_listing(monkeypatch):
    us._cache = (9e18, list(FAKE))       # 만료되지 않는 캐시
    us._last_load_failed = False         # 앞 테스트가 남긴 실패 표시를 물려받지 않는다
    us._missing_markets = ()             # 부분 적재 표시도 물려받지 않는다
    us._cache_ttl_sec = us.LISTING_TTL_SEC
    us._partial_retry_at = 0.0
    us._fetch_inflight = None            # 앞 테스트가 남긴 조달에 얹히지 않는다
    yield
    us._cache = None
    us._last_load_failed = False
    us._missing_markets = ()
    us._cache_ttl_sec = us.LISTING_TTL_SEC
    us._partial_retry_at = 0.0


class TestSearch:
    def test_exact_symbol_first(self):
        """★심볼 정확일치가 최우선★ 'AAPL' 을 쳤는데 APLE 이 먼저면 안 된다."""
        assert us.search("AAPL")["items"][0]["code"] == "AAPL"

    def test_symbol_prefix_beats_name_match(self):
        names = [i["code"] for i in us.search("BA")["items"]]
        assert names[0] == "BAC"

    def test_company_name_search(self):
        codes = [i["code"] for i in us.search("Apple")["items"]]
        assert "AAPL" in codes and "APLE" in codes

    def test_case_insensitive(self):
        assert us.search("tsla")["items"][0]["code"] == "TSLA"

    def test_exchange_is_kis_code(self):
        """★KIS EXCD 를 그대로 돌려준다★ 시세 조회에 바로 쓰기 위해서다."""
        hit = us.search("TSLA")["items"][0]
        assert hit["market"] == "NAS"

    def test_no_match_says_so(self):
        r = us.search("ZZZZQ")
        assert r["items"] == []
        assert "결과가 없" in r["reason"]

    def test_empty_query_returns_nothing(self):
        r = us.search("")
        assert r["items"] == [] and r["reason"] == ""

    def test_limit_is_respected(self):
        assert len(us.search("A", limit=2)["items"]) == 2

    def test_exchange_of(self):
        assert us.exchange_of("PAPL") == "AMS"
        assert us.exchange_of("아무거나") is None


class TestColdCache:
    """★첫 조회를 기다리게 하지 않는다★ 세 거래소 적재에 실측 14.5초가 걸린다."""

    def test_cold_returns_immediately_with_reason(self, monkeypatch):
        us._cache = None
        started = []
        monkeypatch.setattr(us, "warm_up", lambda: started.append(1) or True)
        r = us.search("AAPL")
        assert r["available"] is False
        assert "준비" in r["reason"]
        assert started, "백그라운드 적재를 시작하지 않았다"

    def test_repeated_failure_is_not_called_preparing(self, monkeypatch):
        """★'아직 안 왔다' 와 '못 받았다' 를 같은 문장으로 접지 않는다★

        상장목록이 계속 안 오는 고객이 종전에는 영원히 '준비하고 있습니다' 를 읽고
        조금만 더 기다리면 되는 줄 알았다.
        """
        us._cache = None
        us._last_load_failed = True                     # 지난 적재가 0행으로 끝났다
        monkeypatch.setattr(us, "warm_up", lambda: True)
        r = us.search("AAPL")
        assert r["available"] is False and r["items"] == []
        assert "가져오지 못했습니다" in r["reason"]
        assert "준비하고 있습니다" not in r["reason"]

    def test_failure_reason_leaks_no_url_or_body(self, monkeypatch):
        """사유는 고정 문장이다 — 요청 URL·거래소 응답 본문이 화면으로 새면 안 된다."""
        us._cache = None
        us._last_load_failed = True
        monkeypatch.setattr(us, "warm_up", lambda: True)
        reason = us.search("AAPL")["reason"]
        assert "http" not in reason.lower() and "{" not in reason

    def test_load_failure_marks_the_flag(self, monkeypatch):
        """한 바퀴를 다 돌고도 0행이면 그 사실이 남아야 다음 검색이 다르게 말한다."""
        import sys
        import types

        fake = types.ModuleType("FinanceDataReader")

        def _boom(_name):
            raise RuntimeError("전 거래소 실패")

        fake.StockListing = _boom
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        us._cache = None
        us._last_load_failed = False
        assert us._load_listing() == []
        assert us._last_load_failed is True

    def test_successful_load_clears_the_flag(self, monkeypatch):
        """다시 받아지면 실패 표시가 걷힌다 — 낫는 것을 못 보면 안 된다."""
        import sys
        import types

        import pandas as pd

        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = lambda _n: pd.DataFrame(
            {"Symbol": ["BAC"], "Name": ["Bank of America"]})
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        us._cache = None
        us._last_load_failed = True
        assert us._load_listing()
        assert us._last_load_failed is False

    def test_exchange_of_does_not_block(self, monkeypatch):
        """캐시가 비었으면 받아오지 않고 None — 시세 경로가 14초 멈추면 안 된다."""
        us._cache = None
        monkeypatch.setattr(us, "_load_listing",
                            lambda: pytest.fail("캐시 없는데 상장목록을 받으러 갔다"))
        assert us.exchange_of("AAPL") is None


class TestSymbolFiltering:
    def test_only_plain_tickers(self, monkeypatch):
        """우선주·워런트(BRK.B, ABC.W)·지수(^GSPC)는 시세 경로가 달라 담지 않는다."""
        import sys
        import types

        import pandas as pd

        df = pd.DataFrame({
            "Symbol": ["AAPL", "BRK.B", "^GSPC", "TOOLONGSYM"],
            "Name": ["Apple", "Berkshire B", "S&P 500", "Long"],
        })
        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = lambda name: df if name == "NASDAQ" else pd.DataFrame(
            {"Symbol": [], "Name": []})
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        us._cache = None
        rows = us._load_listing()
        assert [s for s, _n, _e in rows] == ["AAPL"]

    def test_one_exchange_failure_does_not_lose_others(self, monkeypatch):
        import sys
        import types

        import pandas as pd

        def _listing(name):
            if name == "NASDAQ":
                raise RuntimeError("나스닥 실패")
            return pd.DataFrame({"Symbol": ["BAC"], "Name": ["Bank of America"]})

        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = _listing
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        us._cache = None
        rows = us._load_listing()
        assert "BAC" in [s for s, _n, _e in rows]


class TestPartialListing:
    """세 거래소 중 일부만 받아졌을 때 — 유니버스의 절반이 조용히 사라지던 자리.

    ★왜 중요한가★ 모듈 docstring 의 2026-08-24 실측으로 NASDAQ 3,978 · NYSE 2,796 ·
    AMEX 317(=7,091)이다. NASDAQ 하나만 빠져도 **56%** 가 사라지고 AAPL·TSLA·NVDA 가
    전부 그 안이다. 종전에는 그 상태가 12시간 캐시되고, 고객에게는 「검색 결과가
    없습니다.」 라는 사실이 아닌 문장만 갔다.
    """

    @staticmethod
    def _fdr(monkeypatch, failing):
        import sys
        import types

        import pandas as pd

        rows = {"NASDAQ": ("AAPL", "Apple Inc."),
                "NYSE": ("BAC", "Bank of America"),
                "AMEX": ("PAPL", "Pineapple Financial")}

        def _listing(name):
            if name in failing:
                raise RuntimeError("%s 실패" % name)
            sym, nm = rows[name]
            return pd.DataFrame({"Symbol": [sym], "Name": [nm]})

        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = _listing
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)

    def test_missing_exchange_is_recorded(self, monkeypatch):
        self._fdr(monkeypatch, {"NASDAQ"})
        us._cache = None
        assert us._load_listing()
        assert us._missing_markets == ("NASDAQ",)

    def test_full_load_records_nothing_missing(self, monkeypatch):
        """다 받아지면 표시가 걷힌다 — 낫는 것을 못 보면 안 된다."""
        self._fdr(monkeypatch, set())
        us._cache = None
        us._missing_markets = ("NASDAQ",)
        assert len(us._load_listing()) == 3
        assert us._missing_markets == ()
        assert us._cache_ttl_sec == us.LISTING_TTL_SEC

    def test_partial_load_is_not_held_for_half_a_day(self, monkeypatch):
        """부분 성공을 12시간 붙들면 일시적 실패 한 번이 반나절을 먹는다."""
        self._fdr(monkeypatch, {"NASDAQ"})
        us._cache = None
        us._load_listing()
        assert us._cache_ttl_sec == us.PARTIAL_TTL_SEC
        assert us.PARTIAL_TTL_SEC < us.LISTING_TTL_SEC

    def test_partial_cache_still_serves_what_it_has(self, monkeypatch):
        """★있는 것을 뺏지 않는다★ 보충 시한이 지나도 받아진 거래소는 계속 검색된다."""
        self._fdr(monkeypatch, {"NASDAQ"})
        us._cache = None
        us._load_listing()
        # 보충 시한(15분)을 훌쩍 넘긴 것처럼 만든다 — 캐시 자체는 12시간 유효하다.
        us._cache = (us._cache[0] - us.PARTIAL_TTL_SEC * 2, us._cache[1])
        monkeypatch.setattr(us, "_retry_partial", lambda: None)
        assert [i["code"] for i in us.search("BAC")["items"]] == ["BAC"]

    def test_zero_results_does_not_claim_the_symbol_is_absent(self, monkeypatch):
        """NASDAQ 이 빠진 채 AAPL 을 찾으면 「검색 결과가 없습니다」는 거짓말이다."""
        monkeypatch.setattr(us, "_retry_partial", lambda: None)
        us._missing_markets = ("NASDAQ",)
        r = us.search("AAPL9")
        assert r["items"] == []
        assert "검색 결과가 없습니다" not in r["reason"]
        assert "NASDAQ" in r["reason"]

    def test_results_are_not_presented_as_the_whole_market(self, monkeypatch):
        """결과가 나와도 목록이 반쪽이면 그 사실을 말한다(§178)."""
        monkeypatch.setattr(us, "_retry_partial", lambda: None)
        us._missing_markets = ("NASDAQ",)
        r = us.search("BAC")
        assert [i["code"] for i in r["items"]] == ["BAC"]
        assert "NASDAQ" in r["reason"]

    def test_full_listing_says_nothing_extra(self, monkeypatch):
        """온전할 때의 문구는 한 글자도 안 바뀐다."""
        assert us.search("BAC")["reason"] == ""
        assert us.search("ZZZZ")["reason"] == "검색 결과가 없습니다."

    def test_note_leaks_no_url_or_body(self, monkeypatch):
        """거래소 이름만 — 요청 URL·응답 본문이 화면으로 새면 안 된다."""
        monkeypatch.setattr(us, "_retry_partial", lambda: None)
        us._missing_markets = ("NASDAQ", "AMEX")
        reason = us.search("BAC")["reason"]
        assert "http" not in reason.lower() and "{" not in reason
        assert "NASDAQ·AMEX" in reason

    def test_partial_refill_is_not_retried_every_search(self, monkeypatch):
        """보충이 또 실패해도 14.5초짜리 적재를 검색마다 새로 띄우면 안 된다.

        ★구현이 아니라 «외부를 몇 번 두드렸나» 를 잰다★ 스레드를 띄우는지가 아니라
        실제 조달이 몇 번 도는지를 센다 — 조달 방식이 바뀌어도 이 규칙은 그대로다.
        """
        import threading as _t

        calls = []
        running = _t.Event()
        release = _t.Event()

        def _slow_fetch():
            calls.append(1)
            running.set()
            release.wait(10)
            return []

        monkeypatch.setattr(us, "_fetch_listing", _slow_fetch)
        us._fetch_inflight = None
        us._missing_markets = ("NASDAQ",)
        us._partial_retry_at = 0.0
        try:
            us._retry_partial()
            assert running.wait(5), "보충 조달이 시작되지 않았다"
            us._retry_partial()
            assert len(calls) == 1
        finally:
            release.set()

    def test_full_listing_never_spawns_a_refill(self, monkeypatch):
        monkeypatch.setattr(us, "_fetch_listing",
                            lambda: pytest.fail("온전한데 보충을 띄웠다"))
        us._missing_markets = ()
        us._retry_partial()
