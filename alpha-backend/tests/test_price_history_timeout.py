"""FDR 호출 무한대기 방지 회귀 테스트 (2026-08-08 실장애 사후조치).

`_fdr_read` 가 데드라인 안에서 반드시 돌아오는지 고정한다. 이 보호가 없으면
FDR 이 응답을 주지 않을 때(데이터소스가 `requests` 타임아웃을 노출하지 않는
경우) 이 함수를 직접 부르는 호출부의 asyncio 이벤트 루프가 영구히 멈춘다 —
단일 워커 프로세스에서는 `/api/health` 를 포함한 전 요청이 응답 불가 상태가
되고, render-keepalive 크론이 계속 실패한다. 실제로 이 경로(app/ai/
ai_scheduler.py의 22:00 최적화 루프가 asyncio.to_thread 없이 _strategy_price_data
를 직접 호출)에서 벌어졌던 실장애를 재현·고정한다.
"""

import sys
import time
import types

import pytest

from app.services import price_history


class _FakeFDRModule(types.ModuleType):
    def __init__(self, data_reader):
        super().__init__("FinanceDataReader")
        self.DataReader = data_reader


@pytest.fixture(autouse=True)
def _short_timeout(monkeypatch):
    """실제 15초 대신 짧은 데드라인으로 테스트 속도를 확보."""
    monkeypatch.setattr(price_history, "_FDR_TIMEOUT_SEC", 0.3)


def _install_fake_fdr(monkeypatch, data_reader):
    monkeypatch.setitem(sys.modules, "FinanceDataReader", _FakeFDRModule(data_reader))


class TestFdrReadTimeout:
    def test_hanging_call_returns_none_within_deadline(self, monkeypatch):
        """★핵심★ 상대가 응답을 주지 않아도 데드라인 안에 None 으로 돌아온다."""

        def _hang(code, start):
            time.sleep(2)  # 데드라인(0.3s)보다 훨씬 길게 — 무응답 시뮬레이션
            return "이 값은 쓰이지 않아야 한다"

        _install_fake_fdr(monkeypatch, _hang)

        started = time.monotonic()
        result = price_history._fdr_read("005930", "2026-01-01")
        elapsed = time.monotonic() - started

        assert result is None
        assert elapsed < 1.0, f"타임아웃이 지켜지지 않음 — {elapsed:.2f}s 대기"

    def test_fast_call_returns_value(self, monkeypatch):
        sentinel = object()
        _install_fake_fdr(monkeypatch, lambda code, start: sentinel)
        assert price_history._fdr_read("005930", "2026-01-01") is sentinel

    def test_exception_returns_none(self, monkeypatch):
        def _boom(code, start):
            raise RuntimeError("네트워크 오류")

        _install_fake_fdr(monkeypatch, _boom)
        assert price_history._fdr_read("005930", "2026-01-01") is None


class TestPublicFunctionsSurviveHang:
    """상위 함수(real_closes_sync 등)도 무한대기 없이 정직하게 None 을 반환한다."""

    def _hang(self, code, start):
        time.sleep(2)
        return None

    def test_real_closes_sync_survives_hang(self, monkeypatch):
        _install_fake_fdr(monkeypatch, self._hang)
        started = time.monotonic()
        assert price_history.real_closes_sync("005930") is None
        assert time.monotonic() - started < 1.0

    def test_real_quote_sync_survives_hang(self, monkeypatch):
        _install_fake_fdr(monkeypatch, self._hang)
        started = time.monotonic()
        assert price_history.real_quote_sync("005930") is None
        assert time.monotonic() - started < 1.0

    def test_real_ohlcv_sync_survives_hang(self, monkeypatch):
        _install_fake_fdr(monkeypatch, self._hang)
        started = time.monotonic()
        assert price_history.real_ohlcv_sync("005930") is None
        assert time.monotonic() - started < 1.0


class TestOhlcvDates:
    """일봉에 붙는 거래일(`dates`) 회귀 테스트.

    ★왜 있나★ 이 날짜가 없으면 차트가 **마지막 봉이 언제인지 말할 수 없고**,
    고객은 며칠 전 봉을 오늘 값으로 읽는다. 그리고 이걸 붙이다가 실제로
    `df.index or []` 로 썼다가 판다스 `ValueError` 를 냈다 — 그 예외를 상위
    `try` 가 삼켜 **국내·미국 주식 차트가 통째로 사라졌다.** 다시는.
    """

    def _frame(self, n: int = 30):
        import pandas as pd

        idx = pd.date_range("2026-07-01", periods=n, freq="D")
        return pd.DataFrame(
            {
                "Open": [100.0 + i for i in range(n)],
                "High": [101.0 + i for i in range(n)],
                "Low": [99.0 + i for i in range(n)],
                "Close": [100.5 + i for i in range(n)],
                "Volume": [1000.0] * n,
            },
            index=idx,
        )

    def test_dates_align_with_bars(self, monkeypatch):
        df = self._frame(30)
        _install_fake_fdr(monkeypatch, lambda code, start: df)
        out = price_history.real_ohlcv_sync("005930", days=60, min_len=10)
        assert out is not None, "판다스 Index 를 불리언 평가하면 여기서 None 이 된다"
        assert len(out["dates"]) == len(out["closes"]) == 30
        assert out["dates"][0] == "2026-07-01"
        assert out["dates"][-1] == "2026-07-30"

    def test_unreadable_index_keeps_positions(self):
        """읽을 수 없는 인덱스는 **빈 문자열로 자리를 지킨다** — 밀리면 전부 어긋난다."""

        class _Frame:
            index = ["2026-07-01", object(), "2026-07-03"]

        assert price_history._index_dates(_Frame()) == ["2026-07-01", "", "2026-07-03"]
