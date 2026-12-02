"""market_dashboard 의 FDR 예산 — «고객이 기다리는 시간» 을 잰다.

★지어낸 문제가 아니다(2026-09-20 · 소스로 셌다)★ 이 라우터의 FDR 호출 네 자리
(`_fetch_indices`·`_fetch_fx`·`_fetch_stock_quotes`·`_fetch_us_indices`)에는
타임아웃이 **한 곳도 없었다.** FDR 이 감싸는 소스가 TCP 연결만 받고 답을 멈추면
`fdr.DataReader()` 는 영영 돌아오지 않는다 — PC 앱 투자분석 화면이 부르는
`/api/market/overview`·`/movers` 가 그대로 멎었다.

★구현이 아니라 고객이 기다리는 시간을 잰다★ 멎은 조달을 실제로 걸어 두고
⑴ 예산 안에 답이 오는지 ⑵ 그 답이 «빈 상태 + 사유» 인지(가짜 0 이 아니다)
⑶ 상대가 나은 뒤 다시 받아지는지를 본다.
"""
import threading
import time

import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch

import app.api.routes.market_dashboard as md


_BUDGET = 1.0          # 이 시험이 쓰는 예산(초)
_SLACK = 6.0           # 예산 + 파이썬/TestClient 오버헤드 여유


class _StalledFdr:
    """`DataReader` 가 «답을 멈춘» FDR. 풀어 주기 전에는 돌아오지 않는다."""

    def __init__(self, release: threading.Event):
        self._release = release
        self.calls = 0

    def DataReader(self, *_a, **_kw):  # noqa: N802 — FDR 이름 그대로
        self.calls += 1
        self._release.wait(20)  # 안전 상한 — 픽스처가 나가며 풀어 준다
        raise RuntimeError("stalled")


@pytest.fixture
def stalled_fdr():
    """멎은 FDR 를 걸고, 나갈 때 **반드시 풀어 준다.**

    ★배경 스레드를 남기면 다음 시험이 빈손으로 끝난다★ 풀은 이름당 한 벌이라
    멎은 조달이 매달려 있으면 다음 시험의 조달은 큐에서 대기만 한다.
    """
    release = threading.Event()
    fake = _StalledFdr(release)
    md._cache.clear()
    with patch.object(md, "_fdr", return_value=fake), \
         patch.object(md, "FDR_TIMEOUT_SEC", _BUDGET), \
         patch.object(md, "FDR_BATCH_TIMEOUT_SEC", _BUDGET), \
         patch.object(md, "fetch_us_quotes", return_value={}), \
         patch.object(md, "fetch_us_quote", return_value=None), \
         patch.object(md, "_fetch_upbit_raw", return_value=[]):
        yield fake
    release.set()
    time.sleep(0.2)  # 풀린 조달이 빠져나갈 틈
    md._cache.clear()


@pytest.fixture
def client():
    from main import app
    return TestClient(app)



class TestOverviewBudget:
    def test_멎은_FDR_여도_예산_안에_답한다(self, client, stalled_fdr):
        t0 = time.monotonic()
        r = client.get("/api/market/overview")
        elapsed = time.monotonic() - t0
        assert r.status_code == 200
        assert elapsed < _BUDGET + _SLACK, f"{elapsed:.1f}초나 기다렸다"

    def test_빈_상태와_사유를_낸다_가짜_0_이_아니다(self, client, stalled_fdr):
        body = client.get("/api/market/overview").json()
        assert body["indices"] == []
        assert body["us_indices"] == []
        # 환율은 FDR 가 멎으면 fx_rate 폴백으로 간다 — 그 값에는 출처가 붙는다.
        for row in body["fx"]:
            assert row.get("source") in {"live", "cache", "env", "fallback"}
            assert row.get("source") != "live", "멎은 FDR 가 live 로 둔갑하면 안 된다"
        assert "국내지수 데이터 연결 안 됨" in body["notice"]

    def test_FDR_를_실제로_두드렸다(self, client, stalled_fdr):
        client.get("/api/market/overview")
        assert stalled_fdr.calls > 0, "예산이 조달 자체를 건너뛰면 안 된다"


class TestMoversBudget:
    def test_국내주식_등락상위도_예산_안에_답한다(self, client, stalled_fdr):
        t0 = time.monotonic()
        r = client.get("/api/market/movers?asset=kr_stock&limit=10")
        elapsed = time.monotonic() - t0
        assert r.status_code == 200
        assert elapsed < _BUDGET + _SLACK, f"{elapsed:.1f}초나 기다렸다"
        body = r.json()
        assert body["items"] == []
        assert "국내주식 시세 연결 안 됨" in body["notice"]


class TestRecovery:
    def test_멎었다_나은_뒤에는_다시_받아진다(self, client):
        """★영영 준비 중에 갇히지 않는다★ 예산을 넘긴 회가 다음 회를 막지 않는다."""
        release = threading.Event()
        stalled = _StalledFdr(release)
        md._cache.clear()
        with patch.object(md, "_fdr", return_value=stalled), \
             patch.object(md, "FDR_BATCH_TIMEOUT_SEC", _BUDGET), \
             patch.object(md, "FDR_TIMEOUT_SEC", _BUDGET), \
             patch.object(md, "_fetch_upbit_raw", return_value=[]), \
             patch.object(md, "fetch_us_quotes", return_value={}):
            assert client.get("/api/market/overview").json()["indices"] == []
        release.set()
        time.sleep(0.2)

        md._cache.clear()
        healthy = [
            {"symbol": "KS11", "name": "코스피", "value": 2700.5, "change_pct": 0.42},
        ]
        with patch.object(md, "_fetch_indices", return_value=list(healthy)), \
             patch.object(md, "_fetch_us_indices", return_value=[]), \
             patch.object(md, "_fetch_fx", return_value=[]), \
             patch.object(md, "_fetch_upbit_raw", return_value=[]), \
             patch.object(md, "_fetch_stock_quotes", return_value=[]), \
             patch.object(md, "fetch_us_quotes", return_value={}):
            body = client.get("/api/market/overview").json()
        assert body["indices"] == healthy
        md._cache.clear()


class _NanRowFdr:
    """FDR 가 휴장·미확정일 행을 NaN 으로 끼워 돌려주는 실측 모양(2026-10-22 AAPL·USD/KRW)."""

    def DataReader(self, *_a, **_kw):  # noqa: N802 — FDR 이름 그대로
        import pandas as pd
        return pd.DataFrame(
            {"Close": [339.5, float("nan"), 346.5], "Volume": [10.0, float("nan"), 20.0]},
            index=pd.to_datetime(["2026-10-20", "2026-10-21", "2026-10-22"]),
        )


class TestNanRowFromFdr:
    def test_NaN_행이_끼어도_응답은_JSON_으로_나간다(self, client):
        """★500 으로 터지지 않는다★ NaN 전일 종가가 change_pct 를 NaN 으로 만들어 응답 직렬화가 죽었다."""
        md._cache.clear()
        with patch.object(md, "_fdr", return_value=_NanRowFdr()), \
             patch.object(md, "_fetch_upbit_raw", return_value=[]), \
             patch.object(md, "fetch_us_quotes", return_value={}):
            r = client.get("/api/market/overview")
        md._cache.clear()
        assert r.status_code == 200
        body = r.json()
        # 전일 종가는 NaN 행을 건너뛴 직전 유효 종가(339.5)다 → (346.5-339.5)/339.5
        assert body["us_stocks"][0]["change_pct"] == round((346.5 - 339.5) / 339.5 * 100, 2)
        assert body["fx"][0]["change_pct"] == round((346.5 - 339.5) / 339.5 * 100, 2)
