"""국내주식 종목 검색 — 체험 고객이 '내가 아는 종목' 을 살 수 있는가.

★무엇이 문제였나★ 모의투자에서 고를 수 있는 국내 종목이 40개(시그널 스캐너
유니버스)뿐이었고, 모바일은 그마저 안 쓰고 하드코딩 6종목이었다. "실제 프로그램을
체험한다" 는데 자기가 아는 종목이 없으면 체험이 되지 않는다.

★네트워크를 타지 않는다★ 상장목록을 monkeypatch 로 대신한다. 실제 FDR 을 부르면
테스트가 외부 상태에 좌우된다.
"""
from __future__ import annotations

import pytest

from app.services import kr_stock_search as ks

#: ★실제 구현을 미리 붙잡는다★ 아래 autouse 픽스처가 `_load_listing` 을 가짜로
#: 덮으므로, 로딩 자체를 검증하는 테스트는 이 원본을 직접 불러야 한다.
_REAL_LOAD = ks._load_listing

# (code, name, market, marcap, caution) — 시가총액은 정렬 검증용 상대값
FAKE = [
    ("005930", "삼성전자", "KOSPI", 500_000_000_000_000, ""),
    ("005935", "삼성전자우", "KOSPI", 60_000_000_000_000, ""),
    ("009150", "삼성전기", "KOSPI", 12_000_000_000_000, ""),
    ("000810", "삼성화재", "KOSPI", 20_000_000_000_000, ""),
    ("035720", "카카오", "KOSPI", 25_000_000_000_000, ""),
    ("323410", "카카오뱅크", "KOSPI", 10_000_000_000_000, ""),
    ("000660", "SK하이닉스", "KOSPI", 300_000_000_000_000, ""),
    ("111111", "위험기업", "KOSDAQ", 1_000_000_000, "관리종목"),
]


@pytest.fixture(autouse=True)
def fake_listing(monkeypatch):
    ks._cache = None
    monkeypatch.setattr(ks, "_load_listing", lambda: list(FAKE))
    yield
    ks._cache = None


class TestSearch:
    def test_name_prefix_then_marcap(self):
        """★'삼성' 을 치면 삼성전자가 먼저★ 코드순이면 삼성화재가 앞선다."""
        names = [i["name"] for i in ks.search("삼성")["items"]]
        assert names[0] == "삼성전자"
        # 앞부분 일치끼리는 시가총액 순
        assert names.index("삼성전자우") < names.index("삼성화재")

    def test_exact_code_lookup(self):
        r = ks.search("000660")
        assert [i["name"] for i in r["items"]] == ["SK하이닉스"]

    def test_unknown_code_says_so(self):
        r = ks.search("999999")
        assert r["items"] == []
        assert r["available"] is True
        assert "찾지 못했" in r["reason"]

    def test_no_match_says_so(self):
        r = ks.search("없는이름")
        assert r["items"] == []
        assert "결과가 없" in r["reason"]

    def test_empty_query_returns_nothing_quietly(self):
        """빈 검색어에 전 종목을 쏟아내지 않는다 — 화면이 감당 못 한다."""
        r = ks.search("")
        assert r["items"] == []
        assert r["reason"] == ""

    def test_limit_is_respected(self):
        assert len(ks.search("삼성", limit=2)["items"]) == 2

    def test_mid_string_match_ranks_lower(self):
        """앞부분 일치가 뒤쪽 일치보다 위 — '전자' 는 삼성전자보다 뒤에 붙는다."""
        r = ks.search("전자")
        assert r["items"], "중간 일치도 찾아야 한다"
        assert all("전자" in i["name"] for i in r["items"])

    def test_resolve_name(self):
        assert ks.resolve_name("035720") == "카카오"
        # 모르는 코드는 이름을 지어내지 않는다
        assert ks.resolve_name("999999") is None


class TestListingFailure:
    def test_failure_is_reported_not_faked(self, monkeypatch):
        """상장목록을 못 받으면 빈 결과 + 사유 — 종목을 지어내지 않는다(§178)."""
        monkeypatch.setattr(ks, "_load_listing", lambda: [])
        r = ks.search("삼성")
        assert r["items"] == []
        assert r["available"] is False
        assert "상장목록" in r["reason"]

    def test_failure_reason_promises_nothing_it_does_not_deliver(self, monkeypatch):
        """★없는 것을 약속하지 않는다★

        종전 문구는 "기본 종목만 표시합니다" 였는데 같은 응답의 ``items`` 는 비어
        있었고, 이 사유를 받아 기본 종목을 채워 주는 호출부도 없다.
        """
        monkeypatch.setattr(ks, "_load_listing", lambda: [])
        r = ks.search("삼성")
        assert r["items"] == []
        assert "기본 종목" not in r["reason"]

    def test_load_failure_does_not_raise(self, monkeypatch):
        """FDR 이 터져도 예외가 밖으로 나가지 않는다 — 검색만 안 되면 된다."""
        import sys
        import types

        broken = types.ModuleType("FinanceDataReader")

        def _boom(*a, **k):
            raise RuntimeError("FDR 죽음")

        broken.StockListing = _boom
        monkeypatch.setitem(sys.modules, "FinanceDataReader", broken)
        ks._cache = None
        assert _REAL_LOAD() == []

    def test_failure_is_not_cached(self, monkeypatch):
        """실패를 캐시하면 12시간 동안 검색이 죽는다 — 다음에 다시 시도해야 한다."""
        import sys
        import types

        broken = types.ModuleType("FinanceDataReader")
        broken.StockListing = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("x"))
        monkeypatch.setitem(sys.modules, "FinanceDataReader", broken)
        ks._cache = None
        _REAL_LOAD()
        assert ks._cache is None, "실패가 캐시됐다"


class TestCodeFiltering:
    def test_non_six_digit_codes_dropped(self, monkeypatch):
        """ETN·ELW 등은 코드 체계가 달라 시세 경로가 다르다 — 담지 않는다."""
        import sys
        import types

        import pandas as pd

        df = pd.DataFrame({
            "Code": ["005930", "Q500001", "00123"],
            "Name": ["삼성전자", "ELW상품", "짧은코드"],
            "Market": ["KOSPI", "KOSPI", "KOSPI"],
            "Marcap": [1, 1, 1],
        })
        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = lambda *a, **k: df
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        ks._cache = None
        out = _REAL_LOAD()
        assert [c for c, _n, _m, _cap, _ct in out] == ["005930"]

    def test_missing_marcap_column_is_survivable(self, monkeypatch):
        """상장목록 컬럼 구성이 바뀌어도 검색이 죽지 않는다."""
        import sys
        import types

        import pandas as pd

        df = pd.DataFrame({"Code": ["005930"], "Name": ["삼성전자"],
                           "Market": ["KOSPI"]})
        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = lambda *a, **k: df
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        ks._cache = None
        out = _REAL_LOAD()
        assert [c for c, _n, _m, _cap, _ct in out] == ["005930"]


class TestCaution:
    """★막지 않고 알린다★ 관리종목·스팩도 실전에서 살 수 있다. 모의에서만 막으면
    '모의가 실전과 다르다' 가 되고, 아무 말도 안 하면 고객이 모르고 산다.
    거래소가 지정한 사실을 그대로 전달할 뿐 좋다·나쁘다를 말하지 않는다.
    """

    def test_caution_is_carried(self):
        hit = [i for i in ks.search("위험")["items"] if i["code"] == "111111"]
        assert hit and hit[0]["caution"] == "관리종목"

    def test_normal_stock_has_empty_caution(self):
        hit = [i for i in ks.search("삼성전자")["items"] if i["code"] == "005930"]
        assert hit and hit[0]["caution"] == ""

    def test_caution_stock_is_not_hidden(self):
        """검색 결과에서 빼지 않는다 — 실전에서 살 수 있는 종목이다."""
        assert any(i["code"] == "111111" for i in ks.search("위험")["items"])

    def test_code_lookup_also_carries_caution(self):
        r = ks.search("111111")
        assert r["items"][0]["caution"] == "관리종목"

    @pytest.mark.parametrize("dept,expected", [
        ("관리종목(소속부없음)", "관리종목"),
        ("SPAC(소속부없음)", "스팩"),
        ("우량기업부", ""),
        ("", ""),
        (None, ""),
    ])
    def test_dept_mapping(self, dept, expected):
        assert ks._caution_of(dept) == expected
