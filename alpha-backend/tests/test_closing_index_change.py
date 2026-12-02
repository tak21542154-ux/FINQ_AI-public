"""장 마감 요약의 지수 등락률 — 잰 것만 적는가.

★배경(2026-09-17)★ 앞 회차는 「KOSPI: +0.00% | KOSDAQ: +0.00%」 라는 **거짓말**을
없앴다. 그런데 없앤 자리는 빈칸이었다 — 고객은 장 마감 요약에서 코스피·코스닥
등락을 **아예 볼 수 없었다**(`market_data=None` 고정). 이 회차가 그 값을 실제로
채운다. 여기서 못 박는 것은 두 가지다.

1. 재면 **잰 값이 그대로** 요약 글·API 응답에 나온다.
2. **못 재면 0.0 이 아니라 「미연동」** 이다 — 특히 휴장·데이터 지연으로 FDR 의
   마지막 봉이 며칠 전인 경우, 그 값을 「오늘 지수」로 적으면 안 된다(§178).
"""

import asyncio
from unittest.mock import MagicMock, patch

import pytest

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


# ── real_index_change_sync ───────────────────────────────────────────────────


@pytest.mark.real_index_fetch
class TestRealIndexChangeSync:
    def _read(self, rows):
        return lambda code, start: _FakeDF(rows)

    def test_measures_change_from_last_two_closes(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "_fdr_read",
            self._read([("2026-09-16", 2000.0), ("2026-09-17", 2050.0)]),
        )
        got = price_history.real_index_change_sync("KS11", "2026-09-17")
        assert got == pytest.approx(2.5)

    def test_negative_change_is_kept_signed(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "_fdr_read",
            self._read([("2026-09-16", 2000.0), ("2026-09-17", 1960.0)]),
        )
        assert price_history.real_index_change_sync("KS11", "2026-09-17") == pytest.approx(-2.0)

    def test_stale_last_bar_is_refused(self, monkeypatch):
        """★핵심★ 마지막 봉이 어제 것이면 «오늘 지수» 로 적지 않는다."""
        monkeypatch.setattr(
            price_history, "_fdr_read",
            self._read([("2026-09-15", 2000.0), ("2026-09-16", 2050.0)]),
        )
        assert price_history.real_index_change_sync("KS11", "2026-09-17") is None

    def test_no_data_is_none(self, monkeypatch):
        monkeypatch.setattr(price_history, "_fdr_read", lambda code, start: None)
        assert price_history.real_index_change_sync("KS11", "2026-09-17") is None

    def test_single_bar_is_none(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "_fdr_read", self._read([("2026-09-17", 2050.0)]),
        )
        assert price_history.real_index_change_sync("KS11", "2026-09-17") is None

    def test_zero_prev_close_is_none(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "_fdr_read",
            self._read([("2026-09-16", 0.0), ("2026-09-17", 2050.0)]),
        )
        assert price_history.real_index_change_sync("KS11", "2026-09-17") is None


# ── fetch_index_changes ──────────────────────────────────────────────────────


class TestFetchIndexChanges:
    def test_returns_measured_keys_only(self, monkeypatch):
        def fake(symbol, on_date=None):
            return 1.23 if symbol == "KS11" else None

        monkeypatch.setattr(price_history, "real_index_change_sync", fake)
        got = asyncio.run(price_history.fetch_index_changes("2026-09-17"))
        # 코스닥을 못 쟀다고 0.0 을 넣지 않는다 — **키 자체가 없다.**
        assert got == {"kospi": 1.23}

    def test_none_when_nothing_measured(self, monkeypatch):
        monkeypatch.setattr(price_history, "real_index_change_sync", lambda *a, **kw: None)
        assert asyncio.run(price_history.fetch_index_changes("2026-09-17")) is None

    def test_both_measured(self, monkeypatch):
        monkeypatch.setattr(
            price_history, "real_index_change_sync",
            lambda symbol, on_date=None: 0.5 if symbol == "KS11" else -0.7,
        )
        assert asyncio.run(price_history.fetch_index_changes("2026-09-17")) == {
            "kospi": 0.5, "kosdaq": -0.7,
        }


# ── 장 마감 요약 글 ───────────────────────────────────────────────────────────


class TestClosingSummaryText:
    """`ReportGenerator` 가 잰 값을 실제로 글로 적는가 (고객이 읽는 문장)."""

    def _report(self, market_data):
        from app.ai.report_generator import ReportGenerator
        return ReportGenerator().generate_closing_report(market_data=market_data)

    def test_measured_indices_appear_in_summary(self):
        r = self._report({"kospi": 2.5, "kosdaq": -0.7})
        assert r["kospi_return_pct"] == 2.5
        assert r["kosdaq_return_pct"] == -0.7
        assert "KOSPI: +2.50% | KOSDAQ: -0.70%" in r["summary"]
        assert "지수 등락률 미연동" not in r["summary"]
        # 「오늘 지수」 줄도 잰 값을 말한다.
        assert "+2.50%" in r["tomorrow_outlook"]

    def test_unmeasured_stays_not_wired(self):
        r = self._report(None)
        assert r["kospi_return_pct"] is None
        assert "0.00%" not in r["summary"]
        assert "지수 등락률 미연동" in r["summary"]

    def test_partial_measure_does_not_fabricate_the_other(self):
        """코스피만 쟀으면 코스닥을 0% 로 적지 않는다."""
        r = self._report({"kospi": 1.1})
        assert r["kospi_return_pct"] == 1.1
        assert r["kosdaq_return_pct"] is None
        assert "KOSDAQ: +0.00%" not in r["summary"]


# ── 스케줄러 파이프라인 ───────────────────────────────────────────────────────


@pytest.mark.asyncio
class TestClosingHandlerUsesMeasuredIndices:
    def _mock_db(self):
        db = MagicMock()
        (db.query.return_value.join.return_value.filter.return_value
           .limit.return_value.all.return_value) = []
        return db

    async def _run(self, index_changes):
        from app.ai import ai_scheduler

        mock_generator = MagicMock()
        mock_generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "코스피가 전일 대비 +2.50% 마감했습니다",
            "summary": "요약",
        }

        async def fake_fetch(*a, **kw):
            return index_changes

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.fetch_index_changes_settled", fake_fetch),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=self._mock_db()),
            patch("app.ai.ai_scheduler.save_broadcast_message"),
        ):
            await ai_scheduler.default_closing_handler()

        return mock_generator.generate_closing_report.call_args.kwargs

    async def test_measured_indices_reach_the_report(self):
        kwargs = await self._run({"kospi": 2.5, "kosdaq": -0.7})
        assert kwargs["market_data"] == {"kospi": 2.5, "kosdaq": -0.7}

    async def test_unmeasured_passes_none_not_zero(self):
        kwargs = await self._run(None)
        assert kwargs["market_data"] is None
        # 0.0 은 «0% 로 마감했다» 는 단정이 된다 — 절대 넘기지 않는다.
        assert kwargs["market_data"] != {"kospi": 0.0, "kosdaq": 0.0}


# ── 15:30 «정각» 에 아직 안 올라온 봉 ────────────────────────────────────────


class _Sleeps:
    """실제로 잠들지 않고 «얼마를 기다렸는지» 만 기록한다."""

    def __init__(self):
        self.waited = []

    async def __call__(self, sec):
        self.waited.append(sec)


def _scripted(*rounds):
    """호출될 때마다 미리 적어 둔 답을 차례로 돌려주는 `fetch_index_changes` 대역."""
    seq = list(rounds)

    async def fake(on_date=None):
        return seq.pop(0) if seq else rounds[-1]

    return fake


@pytest.mark.asyncio
class TestSettledWaitsOnlyWhenTheBarIsLate:
    """★고객이 겪던 실패★ 장 마감 요약이 15:30 정각에 도는데 그 순간 FDR 에 오늘
    봉이 없으면, 날짜 검사가 값을 버려 고객 폰엔 또 「지수 등락률 미연동」 이 찍혔다.
    늦을 때만 몇 분 더 묻고, 지어내지는 않는다.
    """

    async def _run(self, fake, **kw):
        sleeps = _Sleeps()
        with patch.object(price_history, "fetch_index_changes", fake):
            got = await price_history.fetch_index_changes_settled(
                attempts=kw.pop("attempts", 4),
                delay_sec=kw.pop("delay_sec", 60.0),
                sleep=sleeps,
            )
        return got, sleeps.waited

    async def test_already_up_costs_no_wait(self):
        """봉이 제때 올라와 있으면 **한 순간도** 늦어지지 않는다(동작 무변화)."""
        got, waited = await self._run(_scripted({"kospi": 1.2, "kosdaq": -0.3}))
        assert got == {"kospi": 1.2, "kosdaq": -0.3}
        assert waited == []

    async def test_late_bar_is_picked_up(self):
        """두 번 비어 있다가 올라오면 그 값을 싣는다 — 여태는 빈칸이었다."""
        got, waited = await self._run(_scripted(None, None, {"kospi": 0.5, "kosdaq": 0.9}))
        assert got == {"kospi": 0.5, "kosdaq": 0.9}
        assert waited == [60.0, 60.0]

    async def test_half_measured_keeps_asking(self):
        """반쪽(코스피만)은 «다 찬 것» 이 아니다 — 코스닥이 올 때까지 더 묻는다."""
        got, waited = await self._run(_scripted({"kospi": 0.5}, {"kospi": 0.5, "kosdaq": 0.9}))
        assert got == {"kospi": 0.5, "kosdaq": 0.9}
        assert waited == [60.0]

    async def test_never_measured_stays_none(self):
        """끝내 못 재면 ``None`` — 기다렸다고 0.0 을 지어내지 않는다(§178)."""
        got, waited = await self._run(_scripted(None))
        assert got is None
        assert waited == [60.0, 60.0, 60.0]

    async def test_half_measured_to_the_end_is_returned_as_is(self):
        """코스닥이 끝내 안 오면 코스피만 돌려준다 — 없는 키를 0.0 으로 메우지 않는다."""
        got, _ = await self._run(_scripted({"kospi": 0.5}), attempts=2)
        assert got == {"kospi": 0.5}
        assert "kosdaq" not in got

    async def test_single_attempt_never_waits(self):
        """`attempts=1` 은 종전 동작과 **완전히 같다**(한 번 보고 만다)."""
        got, waited = await self._run(_scripted(None), attempts=1)
        assert got is None
        assert waited == []

    async def test_defaults_come_from_module_constants_at_call_time(self):
        """기본값은 호출 시점에 상수에서 읽는다 — 테스트·운영이 값을 갈아끼울 수 있다."""
        sleeps = _Sleeps()
        with (
            patch.object(price_history, "fetch_index_changes", _scripted(None)),
            patch.object(price_history, "CLOSING_INDEX_RETRY_ATTEMPTS", 3),
            patch.object(price_history, "CLOSING_INDEX_RETRY_DELAY_SEC", 7.0),
        ):
            got = await price_history.fetch_index_changes_settled(sleep=sleeps)
        assert got is None
        assert sleeps.waited == [7.0, 7.0]


class TestOnlyTheSchedulerWaits:
    """사람이 기다리는 HTTP 요청은 **기다리면 안 된다** — 응답이 5분 멎는다."""

    def test_closing_route_uses_the_non_waiting_fetch(self):
        import inspect

        from app.api.routes import ai as ai_routes

        src = inspect.getsource(ai_routes)
        assert "fetch_index_changes_settled" not in src
        assert "await fetch_index_changes()" in src

    def test_closing_handler_uses_the_waiting_fetch(self):
        import inspect

        from app.ai import ai_scheduler

        src = inspect.getsource(ai_scheduler.default_closing_handler)
        assert "await fetch_index_changes_settled()" in src
