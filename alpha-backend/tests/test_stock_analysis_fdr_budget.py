"""종목분석 일봉 로더의 «벽시계 예산» — 멎은 시세 출처가 워커 스레드를 영영 먹지 못하게 한다.

★지어낸 문제가 아니다★ `aa9cdea43`(시세 라우터)·`814676f7b`(스크린샷 제안)·
`7f8c2f4f1`(백테스트)가 같은 병을 세 곳에서 닫으면서 「아직 안 센 FDR 자리」를
BACKLOG `ᶠᵈʳ-c¹ᵃ` 로 남겼다. 그 자리를 세어 보니 참이었다 —

    app/ai/stock_analysis_ai.py:568  closes, volumes = await asyncio.to_thread(
                                         _fetch_stock_candles, code)

`asyncio.to_thread` 에는 타임아웃이 없다. FDR 상대가 답을 멈추면 그 워커 스레드는
**영영 안 돌아오고**, 그런 요청이 쌓이면 스레드풀이 말라 주문·잔고를 포함한 백엔드
전체가 답을 멈춘다. 고객이 PC 에서 실제로 부르는 길이다
(`alpha-desktop/src/api/backend.ts:2342` → `POST /api/ai/stock-analysis`).

여기서 재는 것은 셋이다.
 ⑴ 예산을 넘긴 호출은 **예산 안에** 돌아온다(영영 붙잡지 않는다).
 ⑵ 그 회에 고객이 받는 것은 **이미 있던 정직한 빈 상태** 다 — 새 말도, 가짜 지표도 없다.
 ⑶ 종목분석 풀은 스크린샷 제안(`ai`)·백테스트(`backtest`) 풀과 **다른 풀**이다 —
    멎은 종목분석 하나가 남의 예산을 먹으면 안 된다.
"""
import sys
import threading
import time
import types

import pytest

from app.ai import fdr_budget, stock_analysis_ai


class _StuckFdr:
    """DataReader 가 «안 돌아오는» FDR. 실제 망을 타지 않는다.

    ★시험이 끝나면 반드시 놓아 준다★ 예산을 넘긴 호출은 운영에서도 배경에 남아 마저
    도는데(그것이 이 안전장치의 값이다 — 풀을 묶어 가둔다), 시험판에 그대로 두면
    다음 시험이 그 풀을 기다리다 빈손으로 끝난다(`test_market_fdr_budget` 이 실제로 겪었다).
    """

    def __init__(self):
        self.calls = 0
        self.released = threading.Event()

    def DataReader(self, *args, **kwargs):  # noqa: N802 — FDR 의 이름 그대로
        self.calls += 1
        self.released.wait(timeout=30.0)  # 사고가 나도 영영 남지 않게 상한을 둔다
        raise RuntimeError("시세 조회 실패(시험용 — 이 값은 어디에도 안 쓰인다)")

    def release(self):
        self.released.set()


@pytest.fixture
def stuck_fdr(monkeypatch):
    """멎은 FDR 를 `sys.modules` 에 끼운다(로더가 함수 안에서 지연 import 한다)."""
    stuck = _StuckFdr()
    fake = types.ModuleType("FinanceDataReader")
    fake.DataReader = stuck.DataReader
    monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
    monkeypatch.setattr(stock_analysis_ai, "FDR_TIMEOUT_SEC", 0.5)
    yield stuck
    stuck.release()
    time.sleep(0.05)  # 배경 스레드가 빠져나갈 틈


# ── ⑴ 예산 자체 ──────────────────────────────────────────────────────────────

class TestCandleBudget:
    def test_stuck_source_returns_empty_within_budget(self, stuck_fdr):
        began = time.monotonic()
        closes, volumes = stock_analysis_ai._fetch_stock_candles("005930")
        elapsed = time.monotonic() - began
        assert (closes, volumes) == ([], [])
        # 예산의 몇 배가 아니라 «예산 안팎» 에 돌아와야 한다.
        assert elapsed < 5.0, f"예산을 넘겨도 {elapsed:.1f}초나 붙잡았다"
        assert stuck_fdr.calls == 1

    def test_zero_budget_runs_inline(self, monkeypatch):
        """`STOCK_ANALYSIS_FDR_TIMEOUT_SEC=0` 은 안전장치를 끄는 손잡이다(종전 동작)."""
        seen = {}

        def _reader(code, start):
            seen["thread"] = threading.current_thread().name
            raise RuntimeError("시험용")

        fake = types.ModuleType("FinanceDataReader")
        fake.DataReader = _reader
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        monkeypatch.setattr(stock_analysis_ai, "FDR_TIMEOUT_SEC", 0)

        assert stock_analysis_ai._fetch_stock_candles("005930") == ([], [])
        # 예산이 0 이면 풀로 안 보내고 «부른 그 스레드» 에서 그대로 돈다.
        assert seen["thread"] == threading.current_thread().name

    def test_healthy_source_is_untouched(self, monkeypatch):
        """정상일 때 값도 동작도 한 글자도 안 바뀐다."""
        class _Df:
            columns = ("Close", "Volume")

            def __init__(self):
                self._d = {"Close": [1.0, 2.0], "Volume": [10.0, 20.0]}

            def __len__(self):
                return 2

            def __getitem__(self, k):
                return types.SimpleNamespace(tolist=lambda: self._d[k])

        fake = types.ModuleType("FinanceDataReader")
        fake.DataReader = lambda code, start: _Df()
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)

        assert stock_analysis_ai._fetch_stock_candles("005930") == ([1.0, 2.0], [10.0, 20.0])


# ── ⑵ 고객이 받는 것 — 새 말도, 가짜 지표도 없다 ─────────────────────────────

class TestHonestFallback:
    def test_empty_candles_give_the_existing_empty_state(self, stuck_fdr):
        closes, volumes = stock_analysis_ai._fetch_stock_candles("005930")
        section = stock_analysis_ai.build_technical_section(closes, volumes)
        assert section["available"] is False
        assert section["note"] == "일봉 데이터 없음 (실데이터 미연결)"
        # 가짜 지표를 한 칸도 만들지 않는다(§178).
        assert not section.get("indicators")

    def test_no_new_words_leak_to_the_customer(self, stuck_fdr):
        """「예산」·「타임아웃」 같은 말을 고객에게 내밀지 않는다 — 있던 사유 그대로다."""
        closes, volumes = stock_analysis_ai._fetch_stock_candles("005930")
        blob = repr(stock_analysis_ai.build_technical_section(closes, volumes))
        for word in ("예산", "타임아웃", "timeout", "budget"):
            assert word not in blob, f"고객 화면에 새 말 '{word}' 가 샜다"


# ── ⑶ 풀을 나눠 둔다 ─────────────────────────────────────────────────────────

class TestPoolIsSeparate:
    def test_stock_analysis_uses_its_own_pool(self, stuck_fdr):
        stock_analysis_ai._fetch_stock_candles("005930")
        assert "stock_analysis" in fdr_budget._pools
        # 멎은 종목분석이 스크린샷 제안(`ai`)·백테스트(`backtest`) 풀을 먹지 않는다.
        assert fdr_budget._pools["stock_analysis"] is not fdr_budget._pools.get("ai")
        assert fdr_budget._pools["stock_analysis"] is not fdr_budget._pools.get("backtest")
