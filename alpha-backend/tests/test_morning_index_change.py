"""장전 브리핑(08:30)의 지수 등락률 — 직전 거래일을 날짜와 함께 적는가.

★배경(2026-09-17 · BACKLOG ʷʳᵈ-c¹)★ 앞 회차가 장 마감 요약(15:30)에 코스피·
코스닥을 붙였다. 그런데 장전 브리핑은 `market_data=None` 그대로여서 08:30 푸시·
앱 알림함은 지수를 **한 글자도** 말하지 않았다. 08:30 엔 「오늘 지수」라는 것이
아직 없으므로 여기서 적을 수 있는 사실은 **직전 거래일 마감**이다.

여기서 못 박는 것:

1. 재면 **잰 값이 날짜와 함께** 푸시 본문·요약 글에 나온다.
2. 날짜를 **숨기지 않는다** — 연휴 뒤 브리핑에서 나흘 전 값이 「전일대비」로
   읽히면 그건 거짓말이다(§178).
3. 못 재면 0.0 이 아니라 **줄 자체가 없다.**
"""

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from app.ai.report_generator import ReportGenerator
from app.services import price_history


class _FakeTS:
    def __init__(self, text):
        self._text = text

    def strftime(self, fmt):
        assert fmt == "%Y-%m-%d"
        return self._text


class _FakeCol:
    def __init__(self, values):
        self._values = values

    def tolist(self):
        return list(self._values)


class _FakeDF:
    """FDR 일봉 최소 흉내 — `_fdr_read` 가 돌려주는 모양만 맞춘다."""

    def __init__(self, rows):
        self.columns = ["Open", "High", "Low", "Close", "Volume"]
        self.index = [_FakeTS(d) for d, _ in rows]
        self._closes = [c for _, c in rows]

    def __len__(self):
        return len(self._closes)

    def __getitem__(self, key):
        assert key == "Close"
        return _FakeCol(self._closes)


# ── real_index_change_last_sync ──────────────────────────────────────────────


@pytest.mark.real_index_fetch
class TestRealIndexChangeLastSync:
    def _patch(self, monkeypatch, rows, today="2026-09-17"):
        monkeypatch.setattr(price_history, "_fdr_read", lambda code, start: _FakeDF(rows))
        monkeypatch.setattr(price_history, "kst_today", lambda: today)

    def test_returns_last_bar_with_its_date(self, monkeypatch):
        self._patch(monkeypatch, [("2026-09-15", 100.0), ("2026-09-16", 101.2)])
        # 08:30 에 도는 브리핑이다 — 오늘(09-17) 봉이 없어도 **버리지 않는다.**
        assert price_history.real_index_change_last_sync("KS11") == ("2026-09-16", 1.2)

    def test_flat_close_is_a_measurement_not_a_miss(self, monkeypatch):
        self._patch(monkeypatch, [("2026-09-15", 100.0), ("2026-09-16", 100.0)])
        assert price_history.real_index_change_last_sync("KS11") == ("2026-09-16", 0.0)

    def test_stale_bar_is_dropped(self, monkeypatch):
        """열흘 전 봉이면 휴장이 아니라 데이터가 끊긴 것이다 — 최신인 양 보이지 않는다."""
        self._patch(monkeypatch, [("2026-09-04", 100.0), ("2026-09-05", 101.0)])
        assert price_history.real_index_change_last_sync("KS11") is None

    def test_long_holiday_still_measured(self, monkeypatch):
        """나흘 쉬어도(추석) 직전 거래일 마감은 사실이다 — 기본 7일 안이면 쓴다."""
        self._patch(monkeypatch, [("2026-09-10", 100.0), ("2026-09-11", 99.0)])
        assert price_history.real_index_change_last_sync("KS11") == ("2026-09-11", -1.0)

    def test_too_few_bars(self, monkeypatch):
        self._patch(monkeypatch, [("2026-09-16", 100.0)])
        assert price_history.real_index_change_last_sync("KS11") is None

    def test_no_dataframe(self, monkeypatch):
        monkeypatch.setattr(price_history, "_fdr_read", lambda code, start: None)
        assert price_history.real_index_change_last_sync("KS11") is None


# ── fetch_last_index_changes ─────────────────────────────────────────────────


class TestFetchLastIndexChanges:
    def test_both_measured_share_one_as_of(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "real_index_change_last_sync",
            lambda symbol, *a, **kw: ("2026-09-16", 1.2 if symbol == "KS11" else -0.3),
        )
        assert asyncio.run(price_history.fetch_last_index_changes()) == {
            "as_of": "2026-09-16", "kospi": 1.2, "kosdaq": -0.3,
        }

    def test_partial_measure_keeps_key_absent(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "real_index_change_last_sync",
            lambda symbol, *a, **kw: ("2026-09-16", 1.2) if symbol == "KS11" else None,
        )
        got = asyncio.run(price_history.fetch_last_index_changes())
        # 코스닥을 못 쟀다고 0.0 을 넣지 않는다 — **키 자체가 없다.**
        assert got == {"as_of": "2026-09-16", "kospi": 1.2}

    def test_mismatched_dates_are_not_mixed(self, monkeypatch):
        """한 줄에 섞어 적으면 고객은 둘 다 같은 날 것으로 읽는다."""
        monkeypatch.setattr(
            price_history, "real_index_change_last_sync",
            lambda symbol, *a, **kw: ("2026-09-16", 1.2) if symbol == "KS11"
            else ("2026-09-11", 9.9),
        )
        got = asyncio.run(price_history.fetch_last_index_changes())
        assert got == {"as_of": "2026-09-16", "kospi": 1.2}
        assert "kosdaq" not in got

    def test_none_when_nothing_measured(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "real_index_change_last_sync", lambda *a, **kw: None
        )
        assert asyncio.run(price_history.fetch_last_index_changes()) is None


# ── 고객이 읽는 문장 ──────────────────────────────────────────────────────────


class TestMorningBriefingText:
    def _briefing(self, market_data):
        return ReportGenerator().generate_morning_briefing(
            recommendations=[{"stock_code": "005930", "action": "BUY", "confidence": 0.8}],
            market_data=market_data,
        )

    def test_index_line_states_the_date(self):
        line = ReportGenerator.index_summary_line(
            {"as_of": "2026-09-16", "kospi": 1.2, "kosdaq": -0.3}
        )
        assert line == "9월 16일 마감 — 코스피 +1.20% · 코스닥 -0.30%"

    def test_index_line_skips_unmeasured(self):
        assert ReportGenerator.index_summary_line({"as_of": "2026-09-16", "kospi": 1.2}) == (
            "9월 16일 마감 — 코스피 +1.20%"
        )

    def test_index_line_none_when_nothing_measured(self):
        assert ReportGenerator.index_summary_line(None) is None
        assert ReportGenerator.index_summary_line({"as_of": "2026-09-16"}) is None

    def test_summary_carries_the_index(self):
        b = self._briefing({"as_of": "2026-09-16", "kospi": 1.2, "kosdaq": -0.3})
        assert "9월 16일 마감 — 코스피 +1.20% · 코스닥 -0.30%" in b["summary"]

    def test_summary_has_no_index_line_when_unmeasured(self):
        b = self._briefing(None)
        assert "마감 —" not in b["summary"]
        assert "0.00%" not in b["summary"]

    def test_highlights_state_the_date_not_the_word_yesterday(self):
        b = self._briefing({"as_of": "2026-09-16", "kospi": 1.2, "kosdaq": -0.3})
        assert "KOSPI 9월 16일 마감 +1.20%" in b["sector_highlights"]
        assert "KOSDAQ 9월 16일 마감 -0.30%" in b["sector_highlights"]
        assert not any("전일대비" in h for h in b["sector_highlights"])

    def test_flat_close_is_printed(self):
        """보합 0.00% 는 **잰 값**이다 — falsy 라고 사라지면 미연동과 구별이 안 된다."""
        b = self._briefing({"as_of": "2026-09-16", "kospi": 0.0})
        assert "KOSPI 9월 16일 마감 +0.00%" in b["sector_highlights"]

    def test_sentiment_now_moves_with_the_indices(self):
        """★규약이 바뀌었다(2026-09-17 · BACKLOG ʷʳᵈ-c¹ᵇ)★

        앞 회차는 「지수를 붙였다고 감성이 달라지면 안 된다」 였다 — 그때는 보정이
        아무도 안 채우는 `futures` 키에 걸려 있었고, 지수는 글에만 적혔기 때문이다.
        이제 감성은 **잰 지수**를 본다. 같은 알림 한 줄에 「🟢 상승」 과
        「코스피 -3.00%」 가 나란히 찍히던 일이 사라진다.
        """
        recs = (
            [{"stock_code": f"A{i:04d}", "action": "BUY", "confidence": 0.7} for i in range(5)]
            + [{"stock_code": f"B{i:04d}", "action": "SELL", "confidence": 0.3} for i in range(5)]
        )
        gen = ReportGenerator()
        crashed = gen.generate_morning_briefing(
            recommendations=recs, market_data={"as_of": "2026-09-16", "kospi": -3.0}
        )
        without = gen.generate_morning_briefing(recommendations=recs, market_data=None)
        assert without["market_sentiment"] == "NEUTRAL"       # 매수 50% — 지수를 안 보면 중립
        assert crashed["market_sentiment"] == "BEARISH"       # 0.50 - 0.15 = 0.35
        assert "코스피 9월 16일 마감 -3.00%" in crashed["sentiment_reason"]


# ── 스케줄러 파이프라인(고객 푸시·앱 알림함) ──────────────────────────────────


@pytest.mark.asyncio
class TestMorningHandlerUsesMeasuredIndices:
    def _mock_db(self):
        db = MagicMock()
        (db.query.return_value.join.return_value.filter.return_value
           .all.return_value) = []
        return db

    async def _run(self, index_changes):
        from app.ai import ai_scheduler

        async def fake_fetch_closes(*a, **kw):
            return {"005930": [100.0 + i for i in range(60)]}

        async def fake_index(*a, **kw):
            return index_changes

        saved = {}

        def fake_save(db, mtype, title, content):
            saved["title"], saved["body"] = title, content
            return True

        with (
            patch("app.ai.ai_scheduler.fetch_closes_map", fake_fetch_closes),
            patch("app.ai.ai_scheduler.fetch_last_index_changes", fake_index),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=self._mock_db()),
            patch("app.ai.ai_scheduler.save_broadcast_message", fake_save),
        ):
            await ai_scheduler.default_morning_handler()

        return saved

    async def test_push_body_carries_the_index(self):
        saved = await self._run({"as_of": "2026-09-16", "kospi": 1.2, "kosdaq": -0.3})
        # 고객이 실제로 보는 곳 — 푸시 본문과 앱 알림함은 같은 문구다.
        assert "9월 16일 마감 — 코스피 +1.20% · 코스닥 -0.30%" in saved["body"]

    async def test_push_body_says_nothing_when_unmeasured(self):
        saved = await self._run(None)
        assert "마감 —" not in saved["body"]
        assert "0.00%" not in saved["body"]
