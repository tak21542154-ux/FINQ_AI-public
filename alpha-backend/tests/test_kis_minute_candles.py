"""KIS 국내주식 당일 분봉 (FHKST03010200) 테스트 — Phase D1

검증 항목 (실제 KIS 호출 없음 — 전부 목/픽스처로 결정적):
1. 1분봉 → N분봉 집계 정규화 정확성 (OHLCV / 정렬 / date·time 포맷)
2. /api/market/chart interval 파라미터 라우팅 (분봉 envelope / 잘못된 interval 422)
3. 키 미설정 / 토큰 실패 / 장외 빈 응답 → 정직한 빈 캔들 + 사유 notice (mock 캔들 금지)
4. 분봉 30초 TTL 캐시 동작
5. 기존 일봉(interval 미지정) 하위호환 — List[ChartCandle] 그대로
6. 연속조회(페이지네이션) 중복 제거 / 필요한 만큼만 호출 (레이트리밋 배려)
"""

import pytest
from fastapi.testclient import TestClient

import app.adapters.hantu_broker as hantu
from app.adapters.hantu_broker import _aggregate_minute_rows, fetch_minute_candles
from app.api.routes import market


# ── 공통 픽스처 ───────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _reset_state(monkeypatch):
    """시세 토큰 캐시·market TTL 캐시·페이지 지연 초기화 (테스트 격리·가속)."""
    hantu._quote_state.update({"token": "", "expires_at": 0.0, "last_fail_at": 0.0, "base": ""})
    monkeypatch.setattr(hantu, "_MINUTE_PAGE_DELAY_SEC", 0)
    market._cache.clear()
    yield
    market._cache.clear()
    hantu._quote_state.update({"token": "", "expires_at": 0.0, "last_fail_at": 0.0, "base": ""})


@pytest.fixture
def kis_keys(monkeypatch):
    """더미 KIS 키 설정 (값은 어디에도 출력되지 않아야 함)."""
    monkeypatch.setenv("KIS_APP_KEY", "dummy-app-key")
    monkeypatch.setenv("KIS_APP_SECRET", "dummy-app-secret")


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    app.dependency_overrides[get_current_user] = lambda: mock_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _row(date: str, hhmm: str, o: float, h: float, low: float, c: float, v: int) -> dict:
    """KIS output2 1분봉 행 픽스처."""
    return {
        "stck_bsop_date": date,
        "stck_cntg_hour": f"{hhmm}00",
        "stck_oprc": str(o),
        "stck_hgpr": str(h),
        "stck_lwpr": str(low),
        "stck_prpr": str(c),
        "cntg_vol": str(v),
    }


def _rows_desc(date: str, start_hhmm: str, n: int, base: float = 70000.0):
    """start_hhmm 부터 1분씩 과거로 n개 행 (KIS 최신→과거 응답 순서 모사)."""
    hh, mm = int(start_hhmm[:2]), int(start_hhmm[2:])
    total = hh * 60 + mm
    rows = []
    for i in range(n):
        t = total - i
        price = base + t  # 시각에 따라 결정적 가격
        rows.append(_row(date, f"{t // 60:02d}{t % 60:02d}",
                         price, price + 5, price - 5, price + 1, 10))
    return rows


# ════════════════════════════════════════════
# 1. 정규화(집계) 정확성
# ════════════════════════════════════════════

class TestAggregateNormalization:
    def test_5m_ohlcv_aggregation(self):
        """09:00~09:04 1분봉 5개 → 5분봉 1개: OHLCV 정확성."""
        rows = [
            _row("20260712", "0900", 100, 105, 99, 104, 10),
            _row("20260712", "0901", 104, 106, 103, 105, 20),
            _row("20260712", "0902", 105, 107, 104, 106, 30),
            _row("20260712", "0903", 106, 108, 105, 107, 40),
            _row("20260712", "0904", 107, 109, 106, 108, 50),
        ]
        out = _aggregate_minute_rows(rows, 5, 120)
        assert len(out) == 1
        c = out[0]
        assert c["date"] == "2026-07-12"
        assert c["time"] == "09:00"
        assert c["open"] == 100.0    # 버킷 첫 1분봉 시가
        assert c["high"] == 109.0    # 최대
        assert c["low"] == 99.0      # 최소
        assert c["close"] == 108.0   # 마지막 1분봉 종가
        assert c["volume"] == 150    # 합

    def test_1m_passthrough_ascending(self):
        """1분봉은 그대로 통과 — KIS 최신→과거 응답이 시간 오름차순으로 정렬."""
        rows = _rows_desc("20260712", "0910", 5)  # 09:10 → 09:06 (내림차순)
        out = _aggregate_minute_rows(rows, 1, 120)
        assert len(out) == 5
        times = [c["time"] for c in out]
        assert times == sorted(times), "분봉은 시간 오름차순이어야 함"
        assert times[0] == "09:06" and times[-1] == "09:10"
        for c in out:
            assert set(c.keys()) == {"date", "time", "open", "high", "low", "close", "volume"}
            assert c["high"] >= c["low"]

    def test_bucket_alignment_to_0900(self):
        """버킷은 09:00 개장에 정렬 — 09:07 1분봉은 5분봉 09:05 버킷."""
        rows = [_row("20260712", "0907", 100, 101, 99, 100, 10)]
        out = _aggregate_minute_rows(rows, 5, 120)
        assert out[0]["time"] == "09:05"

    def test_count_trims_from_latest(self):
        """count 초과분은 과거부터 잘라 최신 count 개만 반환."""
        rows = _rows_desc("20260712", "0930", 10)  # 09:21~09:30
        out = _aggregate_minute_rows(rows, 1, 3)
        assert [c["time"] for c in out] == ["09:28", "09:29", "09:30"]

    def test_malformed_rows_skipped(self):
        """형식 불량 행은 버린다 — 추측으로 채우지 않음(§178)."""
        rows = [
            _row("20260712", "0900", 100, 105, 99, 104, 10),
            {"stck_bsop_date": "bad", "stck_cntg_hour": "xx"},   # 불량
            {"stck_bsop_date": "20260712", "stck_cntg_hour": ""},  # 불량
        ]
        out = _aggregate_minute_rows(rows, 1, 120)
        assert len(out) == 1


# ════════════════════════════════════════════
# 2. fetch_minute_candles — 정직 처리 (키/토큰/장외)
# ════════════════════════════════════════════

class TestFetchHonesty:
    def test_missing_keys_returns_empty_with_notice(self, monkeypatch):
        """키 미설정 → 빈 캔들 + 사유. HTTP 경로에 진입하지 않는다.

        ★폴백 체인 전부를 지운다★ 시세 자격증명은 KIS_APP_KEY 하나가 아니라
        KIS_REAL_APP_KEY_A → _B → KIS_MOCK_APP_KEY_B 로 이어진다(회장님 지시로
        실전 시세 키 사용, 2026-08-24). KIS_APP_KEY 만 지우면 .env 의 실전 키가
        잡혀 '미설정' 이 아니게 된다.
        """
        for key_env, sec_env, _mock, _label in hantu._QUOTE_KEY_CHAIN:
            monkeypatch.delenv(key_env, raising=False)
            monkeypatch.delenv(sec_env, raising=False)
        monkeypatch.setattr(hantu, "_minute_page",
                            lambda *a, **k: pytest.fail("키 없이 KIS 호출 금지"))
        result = fetch_minute_candles("005930", 1, 30)
        assert result["candles"] == []
        assert "키 미설정" in result["notice"]

    def test_token_failure_returns_empty_with_notice(self, monkeypatch, kis_keys):
        """토큰 발급 실패 → 빈 캔들 + 사유 (mock 캔들 생성 금지)."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "")
        monkeypatch.setattr(hantu, "_minute_page",
                            lambda *a, **k: pytest.fail("토큰 없이 KIS 호출 금지"))
        result = fetch_minute_candles("005930", 1, 30)
        assert result["candles"] == []
        assert "토큰" in result["notice"]

    def test_first_page_error_returns_empty_with_notice(self, monkeypatch, kis_keys):
        """첫 페이지 TR 거절/네트워크 오류 → 빈 캔들 + 사유."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "tok")
        monkeypatch.setattr(hantu, "_minute_page", lambda *a, **k: None)
        result = fetch_minute_candles("005930", 1, 30)
        assert result["candles"] == []
        assert "실패" in result["notice"]

    def test_offhours_empty_page_returns_empty_with_notice(self, monkeypatch, kis_keys):
        """장외/휴장 빈 응답 → 빈 캔들 + 사유 (합성 금지)."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "tok")
        monkeypatch.setattr(hantu, "_minute_page", lambda *a, **k: [])
        result = fetch_minute_candles("005930", 1, 30)
        assert result["candles"] == []
        assert "데이터 없음" in result["notice"]

    def test_happy_path_notice_mentions_today_only(self, monkeypatch, kis_keys):
        """정상 조회 시에도 notice 로 '당일 한정'을 명시한다."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "tok")
        pages = [_rows_desc("20260712", "0929", 10)]
        monkeypatch.setattr(hantu, "_minute_page",
                            lambda client, token, symbol, hhmmss: pages.pop(0) if pages else [])
        result = fetch_minute_candles("005930", 1, 30)
        assert len(result["candles"]) == 10
        assert "당일" in result["notice"]

    def test_invalid_interval_raises(self, kis_keys):
        with pytest.raises(ValueError):
            fetch_minute_candles("005930", 2, 30)


# ════════════════════════════════════════════
# 3. 연속조회(페이지네이션) — 중복 제거·필요한 만큼만
# ════════════════════════════════════════════

class TestPagination:
    def test_single_page_when_count_satisfied(self, monkeypatch, kis_keys):
        """count=30 이면 1페이지(30행)로 충분 — 추가 호출 없음(레이트리밋 배려)."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "tok")
        calls = []

        def page(client, token, symbol, hhmmss):
            calls.append(hhmmss)
            return _rows_desc("20260712", "1000", 30)

        monkeypatch.setattr(hantu, "_minute_page", page)
        result = fetch_minute_candles("005930", 1, 30)
        assert len(calls) == 1
        assert len(result["candles"]) == 30

    def test_pagination_steps_back_and_dedupes(self, monkeypatch, kis_keys):
        """2페이지 연속조회: 기준시각이 과거로 이동하고 겹친 행은 중복 제거."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "tok")
        page1 = _rows_desc("20260712", "1000", 30)   # 10:00 ~ 09:31
        page2 = _rows_desc("20260712", "0931", 30)   # 09:31 ~ 09:02 (09:31 겹침)
        calls = []

        def page(client, token, symbol, hhmmss):
            calls.append(hhmmss)
            return page1 if len(calls) == 1 else page2

        monkeypatch.setattr(hantu, "_minute_page", page)
        result = fetch_minute_candles("005930", 1, 59)  # 2페이지(중복 1행 제거)로 충족
        assert len(calls) == 2
        assert calls[1] == "093000"  # earliest(09:31) - 1분
        times = [(c["date"], c["time"]) for c in result["candles"]]
        assert len(times) == len(set(times)), "중복 분봉 없어야 함"
        assert len(result["candles"]) == 59  # 09:02~10:00 (겹침 1행 제거)

    def test_count_capped_at_120(self, monkeypatch, kis_keys):
        """count 상한 120 — 초과 요청도 120개까지만."""
        monkeypatch.setattr(hantu, "_ensure_quote_token", lambda client: "tok")
        store = {"t": "1500"}

        def page(client, token, symbol, hhmmss):
            rows = _rows_desc("20260712", store["t"], 30)
            hh, mm = int(store["t"][:2]), int(store["t"][2:])
            total = hh * 60 + mm - 30
            store["t"] = f"{total // 60:02d}{total % 60:02d}"
            return rows

        monkeypatch.setattr(hantu, "_minute_page", page)
        result = fetch_minute_candles("005930", 1, 999)
        assert len(result["candles"]) == 120


# ════════════════════════════════════════════
# 4. /api/market/chart interval 라우팅 + 캐시 + 하위호환
# ════════════════════════════════════════════

class TestChartRoute:
    def _fake_fetch(self, candles=None, notice="KIS 당일분봉 — 당일(장중) 데이터만 제공됩니다"):
        def fetch(symbol, interval_min, count):
            return {"candles": candles or [], "notice": notice}
        return fetch

    def test_minute_interval_returns_envelope(self, client, monkeypatch):
        """interval=5m → MinuteChartResponse envelope (code/interval/candles/notice/source)."""
        candles = [{"date": "2026-07-12", "time": "09:00",
                    "open": 100.0, "high": 109.0, "low": 99.0, "close": 108.0, "volume": 150}]
        monkeypatch.setattr(hantu, "fetch_minute_candles", self._fake_fetch(candles))
        resp = client.get("/api/market/chart/005930?interval=5m")
        assert resp.status_code == 200
        data = resp.json()
        assert data["code"] == "005930"
        assert data["interval"] == "5m"
        assert data["source"] == "kis"
        assert "당일" in data["notice"]
        assert data["candles"][0] == candles[0]

    def test_minute_interval_passes_interval_and_caps_count(self, client, monkeypatch):
        """interval → 분 단위 변환, count 상한 120 이 어댑터에 전달된다."""
        seen = {}

        def fetch(symbol, interval_min, count):
            seen.update(symbol=symbol, interval_min=interval_min, count=count)
            return {"candles": [], "notice": "당일 체결 데이터 없음"}

        monkeypatch.setattr(hantu, "fetch_minute_candles", fetch)
        resp = client.get("/api/market/chart/000660?interval=15m&count=999")
        assert resp.status_code == 200
        assert seen == {"symbol": "000660", "interval_min": 15, "count": 120}

    def test_invalid_interval_returns_422(self, client):
        for bad in ("2m", "1h", "minute", "0m"):
            resp = client.get(f"/api/market/chart/005930?interval={bad}")
            assert resp.status_code == 422, f"interval={bad} 는 422 여야 함"

    def test_minute_empty_is_honest(self, client, monkeypatch):
        """키 미설정 등 → 200 + 빈 candles + 사유 notice (가짜 캔들 없음)."""
        monkeypatch.setattr(hantu, "fetch_minute_candles",
                            self._fake_fetch([], notice="KIS API 키 미설정 — 분봉 시세를 제공할 수 없습니다"))
        data = client.get("/api/market/chart/005930?interval=1m").json()
        assert data["candles"] == []
        assert "키 미설정" in data["notice"]

    def test_minute_cache_30s(self, client, monkeypatch):
        """같은 (종목, interval, count) 재요청은 30초 TTL 캐시 — 어댑터 1회만 호출."""
        calls = {"n": 0}

        def fetch(symbol, interval_min, count):
            calls["n"] += 1
            return {"candles": [], "notice": "당일 체결 데이터 없음"}

        monkeypatch.setattr(hantu, "fetch_minute_candles", fetch)
        client.get("/api/market/chart/005930?interval=1m")
        client.get("/api/market/chart/005930?interval=1m")
        assert calls["n"] == 1
        # 다른 interval 은 별도 캐시 키 — 새로 호출
        client.get("/api/market/chart/005930?interval=3m")
        assert calls["n"] == 2

    def test_daily_backward_compat_shape(self, client, monkeypatch):
        """interval 미지정 → 기존 일봉 List[ChartCandle] 그대로 (envelope/신규 필드 없음)."""
        import pandas as pd

        class _FakeFdr:
            @staticmethod
            def DataReader(code, start=None):
                idx = pd.to_datetime(["2026-07-08", "2026-07-09", "2026-07-10"])
                return pd.DataFrame({
                    "Open": [100.0, 101.0, 102.0], "High": [105.0, 106.0, 107.0],
                    "Low": [99.0, 100.0, 101.0], "Close": [104.0, 105.0, 106.0],
                    "Volume": [1000, 1100, 1200],
                }, index=idx)

        monkeypatch.setattr(market, "_fdr", lambda: _FakeFdr)
        resp = client.get("/api/market/chart/005930?period=1W")
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list), "일봉은 기존대로 배열이어야 함(하위호환)"
        assert len(data) == 3
        for c in data:
            assert set(c.keys()) == {"date", "open", "high", "low", "close", "volume"}, \
                "기존 일봉 응답 필드가 변하면 안 됨"
        assert data[0]["date"] == "2026-07-08"

    def test_daily_alias_1d_same_as_default(self, client, monkeypatch):
        """interval=1d 는 일봉 경로 별칭 — 배열 반환."""
        import pandas as pd

        class _FakeFdr:
            @staticmethod
            def DataReader(code, start=None):
                idx = pd.to_datetime(["2026-07-10"])
                return pd.DataFrame({
                    "Open": [100.0], "High": [105.0], "Low": [99.0],
                    "Close": [104.0], "Volume": [1000],
                }, index=idx)

        monkeypatch.setattr(market, "_fdr", lambda: _FakeFdr)
        data = client.get("/api/market/chart/035420?interval=1d&period=1W").json()
        assert isinstance(data, list)
