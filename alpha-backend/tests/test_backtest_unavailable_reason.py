"""test_backtest_unavailable_reason.py — 트레이닝 시스템이 못 돌렸을 때 '왜' 를 말하는가

배경(실측 2026-08-28, `_load_real_prices` 를 FDR 로 직접 호출):
  · '005930' → 270봉 (정상)
  · '999999' → **예외가 아니라 빈 표**(len 0). 소스가 "이 코드엔 데이터 없다" 고 답한 것.
  · 'ZZZZQQ' → HTTPError **404 Not Found** (Yahoo). 소스가 심볼을 못 찾은 것.
  세 갈래인데 `_load_real_prices` 는 셋 다 `None` 하나로 뭉갰고, `run_backtest` 는
  그 `None` 을 늘 같은 한 문장으로 바꿨다:
      "실데이터를 조회할 수 없어 백테스트를 실행하지 않았습니다(§178 — 가짜 수익 미생성)."
  정직하지만 **다음 행동이 없다.** 오타인지, 상장폐지인지, 소스가 잠깐 죽은 건지
  고객이 구분할 수 없어 같은 코드를 계속 다시 눌러 봤다.

  이 사유는 그대로 `/api/backtest/run` 의 `note` 로 나가고, 데스크톱
  `backtestRun.ts:116` 이 `reason: json.note` 로 받아 트레이닝 시스템의
  '결과를 내지 못한 종목' 상자에 찍는다 — 즉 **고객이 읽는 문장**이다.

이 파일이 못 박는 계약:
  ① 소스가 답을 안 줬다  → "잠시 뒤 다시" · 코드를 바꾸라고 하지 않는다
  ② 소스가 404 로 답했다 → 코드 오타 확인(단정하지 않는다)
  ③ 봉이 0개다          → 오타 확인 · 상장 전·상장폐지·거래정지
  ④ 봉이 모자란다        → 몇 개인지 말하고 · 이력이 짧다
  ⑤ 종가가 비어 있다     → 몇 일치가 살아 있는지 말한다
  ⑥ ★갈래는 서로 다른 문장이어야 한다★ (같으면 나눈 의미가 없다)
  ⑦ ★막는 쪽으로 넘기지 않는다★ 봉이 충분하면 결과가 한 글자도 안 바뀐다
  ⑧ ★숫자는 하나도 안 바뀐다★ 실패는 예전과 똑같이 전부 0 · data_source='none'

§178: 사유 문장만 갈래를 나눈다 — 성과 숫자는 한 값도 만들지 않는다.
"""
import sys
import types
from typing import List, Optional

import pandas as pd
import pytest

import app.engine.backtester as bt
from app.engine.backtester import StrategyParams, run_backtest


def _df(rows: int, close: float = 70_000.0, zero_from: Optional[int] = None):
    """FDR 이 주는 모양의 일봉 표."""
    idx = pd.date_range("2026-01-01", periods=rows, freq="D")
    closes = [
        0.0 if (zero_from is not None and i >= zero_from) else close
        for i in range(rows)
    ]
    return pd.DataFrame(
        {
            "Open": closes,
            "High": closes,
            "Low": closes,
            "Close": closes,
            "Volume": [1_000.0] * rows,
        },
        index=idx,
    )


def _raise(exc):
    def _fn(*a, **k):
        raise exc
    return _fn


@pytest.fixture
def fdr(monkeypatch):
    """`_load_real_prices` 안의 `import FinanceDataReader` 를 가로챈다.

    FDR 은 `DataReader` 를 지연 로딩해서 모듈 속성을 갈아끼워도 진짜가 나갈 수 있다
    (실측: 첫 테스트만 실데이터가 나왔다). 그래서 **모듈 자체**를 바꿔 끼운다 —
    함수 안 `import` 는 `sys.modules` 캐시를 그대로 쓴다. 네트워크는 타지 않는다.
    """
    fake = types.ModuleType("FinanceDataReader")
    monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)

    class _Box:
        def set(self, fn):
            fake.DataReader = fn

    return _Box()


def _reason(code: str = "005930", days: int = 365) -> str:
    out: List[str] = []
    prices = bt._load_real_prices(code, days, out)
    assert prices is None, "이 갈래는 시세를 못 받는 경우여야 한다"
    assert out, "사유를 담을 그릇을 줬으면 한 문장은 담겨야 한다"
    return out[0]


class TestReasonBranches:
    def test_source_did_not_answer(self, fdr):
        """① 소스가 던졌다 — 종목 탓이라고 말하지 않는다."""
        fdr.set(_raise(ConnectionError("timed out")))
        r = _reason()
        assert "응답하지 않았습니다" in r
        assert "잠시 뒤 다시" in r
        # 멀쩡한 코드를 계속 고쳐 넣게 만들면 안 된다
        assert "코드를 바꿔" in r

    def test_source_answered_404(self, fdr):
        """② 404 — 코드를 확인하라고 하되 단정하지 않는다."""
        fdr.set(_raise(Exception("404 Client Error: Not Found for url: https://x/ZZZZQQ")))
        r = _reason("ZZZZQQ")
        assert "404" in r
        assert "ZZZZQQ" in r          # 어느 종목 얘기인지 밝힌다
        assert "오타" in r
        assert "잠시 뒤 다시" in r     # 소스 장애일 수도 있다 — 단정하지 않는다

    def test_none_response(self, fdr):
        """③-a 소스가 None 을 줬다."""
        fdr.set(lambda *a, **k: None)
        r = _reason()
        assert "빈 응답" in r

    def test_zero_bars(self, fdr):
        """③-b 봉이 한 건도 없다 — 실측한 '999999' 의 갈래."""
        fdr.set(lambda *a, **k: _df(0))
        r = _reason("999999")
        assert "999999" in r
        assert "한 건도 없습니다" in r
        assert "오타" in r
        assert "상장폐지" in r

    def test_too_few_bars_says_how_many(self, fdr):
        """④ 몇 개뿐인지 숫자로 말한다."""
        fdr.set(lambda *a, **k: _df(10))
        r = _reason("123456")
        assert "10개뿐" in r
        assert f"{bt._MIN_BARS}봉" in r
        assert "이력" in r

    def test_blank_closes(self, fdr):
        """⑤ 봉은 왔는데 종가가 비어 있는 날이 많다."""
        fdr.set(lambda *a, **k: _df(40, zero_from=15))
        r = _reason("123456")
        assert "15일뿐" in r
        assert "거래정지" in r

    def test_parse_failure(self, fdr):
        """칸이 없어 해석을 못 한 경우도 따로 말한다."""
        broken = pd.DataFrame(
            {"Nope": [1.0] * 30},
            index=pd.date_range("2026-01-01", periods=30, freq="D"),
        )
        fdr.set(lambda *a, **k: broken)
        r = _reason("123456")
        assert "해석하지 못했습니다" in r

    def test_branches_are_distinct(self, fdr):
        """⑥ 갈래끼리 문장이 겹치면 나눈 의미가 없다."""
        cases = [
            _raise(ConnectionError("boom")),
            _raise(Exception("404 Not Found")),
            lambda *a, **k: None,
            lambda *a, **k: _df(0),
            lambda *a, **k: _df(10),
            lambda *a, **k: _df(40, zero_from=15),
        ]
        seen = []
        for fn in cases:
            fdr.set(fn)
            seen.append(_reason("123456"))
        assert len(set(seen)) == len(cases), seen

    def test_no_bowl_means_no_change(self, fdr):
        """그릇을 안 주면 예전과 똑같이 None 만 낸다(기존 호출자 보호)."""
        fdr.set(lambda *a, **k: _df(0))
        assert bt._load_real_prices("999999", 365) is None


class TestRunBacktestCarriesReason:
    def test_failure_note_is_the_branch_sentence(self, fdr):
        """실패 note 가 갈래 문장 그대로다 — 이게 고객이 읽는 줄이다."""
        fdr.set(lambda *a, **k: _df(0))
        r = run_backtest(StrategyParams(), stock_code="999999", days=365)
        assert r.data_source == "none"
        assert "한 건도 없습니다" in r.note
        assert "999999" in r.note

    def test_numbers_unchanged_on_failure(self, fdr):
        """⑧ 숫자는 예전과 똑같이 전부 0 — 사유만 바뀐다(§178)."""
        fdr.set(lambda *a, **k: _df(0))
        r = run_backtest(StrategyParams(), stock_code="999999", days=365)
        assert r.total_trades == 0
        assert r.total_return == 0.0
        assert r.total_return_pct == 0.0
        assert r.win_rate == 0.0
        assert r.trades == []
        assert r.daily_returns == []

    def test_success_path_note_untouched(self, fdr):
        """⑦ 봉이 충분하면 결과가 한 글자도 안 바뀐다."""
        idx = pd.date_range("2026-01-01", periods=80, freq="D")
        closes = [70_000.0 + i * 100 for i in range(80)]
        df = pd.DataFrame(
            {"Open": closes, "High": closes, "Low": closes,
             "Close": closes, "Volume": [1_000.0] * 80},
            index=idx,
        )
        fdr.set(lambda *a, **k: df)
        r = run_backtest(StrategyParams(), stock_code="005930", days=80)
        assert r.data_source == "real"
        assert r.note == ""

    def test_legacy_loader_falls_back(self, monkeypatch):
        """사유를 안 담는 로더로 갈아끼워도 예전 문장으로 안전하게 떨어진다."""
        monkeypatch.setattr(
            bt, "_load_real_prices", lambda code, days, reason_out=None: None
        )
        r = run_backtest(StrategyParams(), stock_code="005930", days=365)
        assert r.data_source == "none"
        assert r.note == bt.NOTE_NO_REAL_DATA

    def test_provided_prices_never_touch_the_loader(self, fdr):
        """호출자가 시세를 주면 로더를 안 부른다(기존 계약)."""
        fdr.set(_raise(AssertionError("prices 를 줬는데 로더를 불렀다")))
        prices = [
            {"date": f"2026-01-{i + 1:02d}", "open": 100.0, "high": 100.0,
             "low": 100.0, "close": 100.0, "volume": 1.0}
            for i in range(30)
        ]
        r = run_backtest(StrategyParams(), prices=prices)
        assert r.data_source == "provided"


class TestApiDeliversReason:
    """`/api/backtest/run` 이 그 문장을 고객에게 실제로 실어 보내는가."""

    @pytest.fixture
    def client(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from app.api.routes.backtest import router
        app = FastAPI()
        app.include_router(router)
        return TestClient(app)

    def test_note_reaches_the_response(self, client, fdr):
        fdr.set(lambda *a, **k: _df(0))
        r = client.post("/api/backtest/run", json={"stock_code": "999999", "days": 365})
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["data_source"] == "none"
        assert "한 건도 없습니다" in j["note"]
        assert j["total_trades"] == 0
        assert j["total_return"] == 0.0
