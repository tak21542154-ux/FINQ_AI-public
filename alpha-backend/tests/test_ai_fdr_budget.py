"""AI 경로의 FDR 호출이 «영영» 돌지 않는지 — 예산 안에 정직한 폴백으로 간다.

★지어낸 문제가 아니다★ `app/api/routes/market.py` 의 FDR 세 자리에 타임아웃이 없어
2시간마다 도는 백엔드 전수가 통째로 멎었다(`aa9cdea43`). 그 회차는 그 라우터만 셌고,
「같은 병이 다른 곳에도 있는지」를 BACKLOG `ᶠᵈʳ-c` 로 남겼다. 세어 보니 있었다 —
`POST /api/ai/image-propose`(스크린샷 → 전략 제안)가 타는 두 자리다.

여기서 재는 것은 **판정**이다: 상대가 답을 멈춰도 ⑴ 요청이 답을 내고 ⑵ 그 답이
정직하며(가짜 지표 0건) ⑶ 고객이 올린 종목이 목록에서 사라지지 않는다.
"""
import sys
import threading
import time
import types

import pytest

from app.ai import fdr_budget


class TestWithFdrBudget:
    def test_returns_value(self):
        assert fdr_budget.with_fdr_budget(lambda: 42, timeout=5) == 42

    def test_stuck_call_raises_instead_of_hanging(self):
        release = threading.Event()
        try:
            t0 = time.time()
            with pytest.raises(TimeoutError):
                fdr_budget.with_fdr_budget(lambda: release.wait(timeout=30), timeout=0.3)
            assert time.time() - t0 < 5, "예산을 넘겼는데도 기다렸다"
        finally:
            release.set()  # 배경 스레드를 놓아 준다(다음 파일이 빈손으로 끝나지 않게)

    def test_producer_exception_passes_through(self):
        with pytest.raises(ValueError):
            fdr_budget.with_fdr_budget(
                lambda: (_ for _ in ()).throw(ValueError("nope")), timeout=5)

    def test_zero_budget_is_the_off_switch(self):
        assert fdr_budget.with_fdr_budget(lambda: "inline", timeout=0) == "inline"


class TestMapWithFdrBudget:
    def test_result_len_matches_items(self):
        out = fdr_budget.map_with_fdr_budget(lambda x: x * 2, [1, 2, 3], timeout=5)
        assert out == [2, 4, 6]

    def test_empty_items(self):
        assert fdr_budget.map_with_fdr_budget(lambda x: x, [], timeout=5) == []

    def test_slow_items_become_none_but_keep_their_slot(self):
        release = threading.Event()

        def producer(x):
            if x == "slow":
                release.wait(timeout=30)
                return "late"
            return x.upper()

        try:
            t0 = time.time()
            out = fdr_budget.map_with_fdr_budget(producer, ["a", "slow", "b"], timeout=0.4)
            assert time.time() - t0 < 5, "예산을 넘겼는데도 기다렸다"
            # 자리는 그대로 셋 — 못 받은 자리만 None 이다(종목이 사라지지 않는다).
            assert len(out) == 3
            assert out[0] == "A" and out[2] == "B"
            assert out[1] is None
        finally:
            release.set()

    def test_failing_item_becomes_none_not_an_exception(self):
        def producer(x):
            if x == "boom":
                raise RuntimeError("외부 데이터 장애")
            return x

        assert fdr_budget.map_with_fdr_budget(producer, ["ok", "boom"], timeout=5) == ["ok", None]


class TestStockMatcherFallsBackWhenFdrStalls:
    """종목 마스터를 못 받아도 «영영» 기다리지 않고 DB·고정 유니버스로 간다."""

    def test_stuck_listing_falls_back(self, monkeypatch):
        from app.ai import stock_matcher

        release = threading.Event()

        def stuck_listing(_market):
            release.wait(timeout=30)
            raise AssertionError("여기 오면 안 된다")

        fake = types.ModuleType("FinanceDataReader")
        fake.StockListing = stuck_listing
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        monkeypatch.setattr(fdr_budget, "TIMEOUT_SEC", 0.3)
        monkeypatch.setattr(stock_matcher, "_CACHE",
                            {"ts": 0.0, "by_norm": None, "source": None})
        try:
            t0 = time.time()
            pairs, source = stock_matcher._load_pairs()
            elapsed = time.time() - t0
            assert elapsed < 10, f"FDR 가 멎었는데 {elapsed:.1f}초를 기다렸다"
            # 폴백 소스로 갔고, 지어낸 종목이 아니라 실제 마스터/유니버스다.
            assert source != "fdr_krx"
            assert all(len(c) >= 5 for c, _ in pairs) or pairs == []
        finally:
            release.set()


class TestProposalItemsAnswerWithinBudget:
    """고객이 올린 스크린샷의 종목이 «사라지지도, 지어내지도» 않는다."""

    def test_stuck_scan_yields_honest_fallback_items(self, monkeypatch):
        from app.ai import signal_scanner
        from app.api.routes import ai_propose

        release = threading.Event()

        def stuck_scan(code, name):
            release.wait(timeout=30)
            return None

        monkeypatch.setattr(signal_scanner, "_scan_stock_sync", stuck_scan)
        monkeypatch.setattr(fdr_budget, "BATCH_TIMEOUT_SEC", 0.4)

        matched = [{"code": "005930", "name": "삼성전자"},
                   {"code": "000660", "name": "SK하이닉스"}]
        try:
            t0 = time.time()
            items = ai_propose._build_proposal_items(matched)
            elapsed = time.time() - t0
            assert elapsed < 10, f"FDR 가 멎었는데 {elapsed:.1f}초를 기다렸다"
            # ⑶ 종목이 사라지지 않는다
            assert [i["code"] for i in items] == ["005930", "000660"]
            # ⑵ 정직하다 — 지표를 지어내지 않고 사유를 말한다
            for i in items:
                assert i["score"] is None
                assert "지표 데이터 부족" in i["reason"]
                assert i["suggested"]["drop_pct"] == 5.0
        finally:
            release.set()

    def test_healthy_scan_still_uses_real_metrics(self, monkeypatch):
        from app.ai import signal_scanner
        from app.api.routes import ai_propose

        def ok_scan(code, name):
            return {"score": 77, "reason": "기술적 지표 파생",
                    "suggested": {"drop_pct": 3.0, "tiers": 2, "multiplier": 1.0,
                                  "take_profit_pct": 4.0, "stop_loss_pct": 6.0}}

        monkeypatch.setattr(signal_scanner, "_scan_stock_sync", ok_scan)
        items = ai_propose._build_proposal_items([{"code": "005930", "name": "삼성전자"}])
        assert items[0]["score"] == 77
        assert items[0]["suggested"]["drop_pct"] == 3.0
