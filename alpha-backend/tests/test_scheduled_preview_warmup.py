"""미리보기가 **재보지 않은 구간을 '조건 미성립' 이라고 말하던 것** 회귀 (2026-08-27).

근거(수정 전 실측, FDR 라이브 일봉):
  · 국내주식 120일선 미리보기(days=30)는 워밍업이 104봉밖에 안 남아
    **창 30봉 중 16봉이 판정 불가**였다(대형주 16개 전부 동일).
  · 그 사각지대에 실제 골든크로스가 있으면 화면은 "한 번도 안 걸림" 이라고 말했다 —
    066570 의 2026-08-06 골든크로스가 그랬다(수정 전 entry_hit=False).

고정하는 계약 셋:
  ① 워밍업 봉 수는 **조건별**이다(엔진 `_closes_needed` 한 벌).
  ② 주식은 달력일 ≠ 봉 수라 **환산해서** 받는다.
  ③ 판정하지 못한 봉은 세어서 말한다 — 한 봉도 못 재봤으면 사유를 낸다(§178).
"""

from app.engine.scheduled_preview import (
    INDICATOR_ENTRIES,
    PreviewParams,
    indicator_closes_needed,
    indicator_warmup_bars,
    preview_to_dict,
    simulate,
)


def _rows(closes, date0="2026-02-01"):
    from datetime import date, timedelta
    d0 = date.fromisoformat(date0)
    return [
        {"date": (d0 + timedelta(days=i)).isoformat(),
         "open": c, "high": c * 1.01, "low": c * 0.99, "close": c}
        for i, c in enumerate(closes)
    ]


def _ma_params(window, warm, long_p=120.0):
    return PreviewParams(
        symbol="005930", asset_class="stock", entry_condition_type="ma_cross_up",
        entry_value=long_p, take_profit_pct=999.0, stop_loss_pct=999.0,
        days=len(window), candles=_rows(window, "2026-02-01"),
        warmup_candles=_rows(warm, "2025-01-01"),
    )


class TestWarmupIsPerCondition:
    """① 조건마다 필요한 앞봉이 다르다 — 140 고정은 장기 MA 를 못 덮는다."""

    def test_long_ma_needs_more_than_the_old_flat_140(self):
        assert indicator_closes_needed("ma_cross_up", 120.0) >= 122
        assert indicator_warmup_bars("ma_cross_up", 120.0) >= 142

    def test_short_conditions_keep_the_old_140(self):
        # 짧은 조건에서 받는 봉 수를 줄이지 않는다 — 기존 판정값이 바뀔 이유가 없다.
        for et in ("rsi_below", "macd_cross_up", "bb_lower"):
            assert indicator_warmup_bars(et, 0.0) == 140

    def test_non_indicator_asks_for_nothing(self):
        for et in ("price_below", "price_above", "market"):
            assert et not in INDICATOR_ENTRIES
            assert indicator_warmup_bars(et, 0.0) == 0

    def test_engine_and_preview_share_one_calculation(self):
        """미리보기가 자체 계산을 두면 엔진과 갈린다 — 한 벌인지 본다."""
        from app.engine.scheduled_strategy_engine import _closes_needed

        for et, ev in (("ma_cross_up", 120.0), ("ma_cross_up", 60.0),
                       ("macd_cross_up", 0.0), ("rsi_below", 30.0), ("bb_lower", 0.0)):
            assert indicator_closes_needed(et, ev) == max(26, _closes_needed(et, ev))


class TestUnjudgedBarsAreNotCalledNoSignal:
    """③ 재보지 못한 봉을 '조건 미성립' 에 섞지 않는다."""

    def test_short_warmup_is_counted_not_silently_false(self):
        # 워밍업 60봉 + 창 30봉 = 90봉. 120일선은 앞 119봉이 있어야 만들어지므로
        # 창 전체가 판정 불가다 — 이걸 '안 걸림' 으로 내면 거짓말이다.
        r = simulate(_ma_params([100.0] * 30, [100.0] * 60))
        assert r.data_source == "none"
        assert not r.entry_hit
        assert "판정" in r.unavailable_reason
        assert "122" in r.unavailable_reason, "몇 봉이 필요한지 숫자로 말해야 한다"
        assert r.unjudged_days == 30

    def test_partial_warmup_reports_how_many_bars_were_not_judged(self):
        # 워밍업 110봉 → 앞 몇 봉은 sma120 이 없어 판정 불가, 나머지는 판정된다.
        r = simulate(_ma_params([100.0] * 30, [100.0] * 110))
        assert r.data_source == "real"
        assert 0 < r.unjudged_days < 30

    def test_full_warmup_judges_the_whole_window(self):
        r = simulate(_ma_params([100.0] * 30, [100.0] * 130))
        assert r.data_source == "real"
        assert r.unjudged_days == 0

    def test_no_signal_with_full_warmup_is_still_a_normal_result(self):
        """판정을 다 했는데 신호가 없는 것은 정상 결과다 — 사유를 달지 않는다."""
        r = simulate(_ma_params([100.0] * 30, [100.0] * 130))
        assert r.data_source == "real"
        assert not r.entry_hit
        assert r.unavailable_reason == ""
        assert r.unjudged_days == 0

    def test_dict_carries_the_count_to_the_screen(self):
        d = preview_to_dict(simulate(_ma_params([100.0] * 30, [100.0] * 110)))
        assert d["unjudged_days"] > 0


class TestRouteAsksForEnoughBars:
    """②③ 라우트가 조건에 맞는 워밍업을 달력일로 환산해 받고, 못 잰 구간을 말한다."""

    def test_long_ma_route_requests_warmup_covering_120(self, monkeypatch):
        import asyncio

        from app.api.routes import scheduled_strategy as ss

        seen = {}

        async def _fake(symbol, asset_class, days, warmup=0):
            seen["warmup"] = warmup
            return (_rows([100.0] * 30, "2026-02-01"),
                    _rows([100.0] * 140, "2025-01-01"), "")

        monkeypatch.setattr(ss, "_preview_real_candles", _fake)
        body = ss.ScheduledStrategyPreviewBody(
            asset_class="stock", symbol="005930", entry_condition_type="ma_cross_up",
            entry_value=120.0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
        asyncio.run(ss.preview_scheduled(body, _current=None))
        assert seen["warmup"] >= 142, "120일선은 앞에 122봉+여유가 있어야 한다"

    def test_stock_fetch_converts_bars_to_calendar_days(self, monkeypatch):
        """주식은 주말·휴장에 깎인다 — 워밍업 봉 수를 달력일로 환산해 물어야 한다."""
        import asyncio

        from app.api.routes import paper_trading as pt
        from app.api.routes import scheduled_strategy as ss

        seen = {}

        async def _fake_chart(code, days, market):
            seen["days"] = days
            return {"available": False, "reason": "테스트"}

        monkeypatch.setattr(pt, "_chart_impl", _fake_chart)
        asyncio.run(ss._preview_real_candles("005930", "stock", 30, 142))
        assert seen["days"] >= (30 + 142) * 2, (
            "달력일 환산 없이 물으면 앞에 남는 봉이 모자란다"
        )

    def test_crypto_fetch_is_calendar_equals_bars(self, monkeypatch):
        """코인은 24/7 — 달력일이 곧 봉 수라 두 배로 부풀리지 않는다."""
        import asyncio

        from app.api.routes import paper_trading as pt
        from app.api.routes import scheduled_strategy as ss

        seen = {}

        async def _fake_chart(code, days, market):
            seen["days"] = days
            return {"available": False, "reason": "테스트"}

        monkeypatch.setattr(pt, "_chart_impl", _fake_chart)
        asyncio.run(ss._preview_real_candles("KRW-BTC", "crypto", 30, 142))
        assert seen["days"] == 172

    def test_note_says_which_part_was_not_judged(self, monkeypatch):
        import asyncio

        from app.api.routes import scheduled_strategy as ss

        async def _fake(symbol, asset_class, days, warmup=0):
            # 워밍업이 모자란 상황을 그대로 재현 — 창 앞부분이 판정 불가다.
            return (_rows([100.0] * 30, "2026-02-01"),
                    _rows([100.0] * 110, "2025-01-01"), "")

        monkeypatch.setattr(ss, "_preview_real_candles", _fake)
        body = ss.ScheduledStrategyPreviewBody(
            asset_class="stock", symbol="005930", entry_condition_type="ma_cross_up",
            entry_value=120.0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
        d = asyncio.run(ss.preview_scheduled(body, _current=None))
        assert d["unjudged_days"] > 0
        assert "안 재봄" in d["note"], "안 재본 구간을 화면 문장이 말해야 한다"

    def test_note_stays_clean_when_everything_was_judged(self, monkeypatch):
        import asyncio

        from app.api.routes import scheduled_strategy as ss

        async def _fake(symbol, asset_class, days, warmup=0):
            return (_rows([100.0] * 30, "2026-02-01"),
                    _rows([100.0] * 140, "2025-01-01"), "")

        monkeypatch.setattr(ss, "_preview_real_candles", _fake)
        body = ss.ScheduledStrategyPreviewBody(
            asset_class="stock", symbol="005930", entry_condition_type="ma_cross_up",
            entry_value=120.0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
        d = asyncio.run(ss.preview_scheduled(body, _current=None))
        assert d["unjudged_days"] == 0
        assert "안 재봄" not in d["note"]


class TestDeadEndReasonOffersAPeriodThatWorks:
    """④ '봉이 모자랍니다' 로 끝내지 않는다 — 되는 기간을 함께 말한다 (2026-08-27).

    근거: 상장 얼마 안 된 종목·새로 생긴 페어는 소스가 122봉을 못 준다. 그때 사유는
    "122봉이 있어야 하는데 90봉만 받았습니다" 까지만 말했고, 고객은 **그럼 며칠짜리
    선은 되는지**를 몰라 숫자를 하나씩 낮춰 가며 다시 눌러야 했다.

    ★회귀는 '문구가 있는가' 가 아니라 '권한 기간이 실제로 되는가' 로 고정한다★
    되지도 않는 숫자를 권하면 고객은 두 번 속는다.
    """

    def test_reason_names_a_period_the_customer_can_use(self):
        r = simulate(_ma_params([100.0] * 30, [100.0] * 60))
        assert r.data_source == "none"
        assert "60일선" in r.unavailable_reason, "되는 기간을 숫자로 말해야 한다"

    def test_the_offered_period_actually_judges_the_whole_window(self):
        """권한 기간을 그대로 넣으면 사유 없이·판정 누락 없이 나와야 한다."""
        from app.engine.scheduled_preview import max_judgeable_ma_period

        usable = max_judgeable_ma_period(90, 60)
        assert usable is not None
        r = simulate(_ma_params([100.0] * 30, [100.0] * 60, long_p=float(usable)))
        assert r.data_source == "real"
        assert r.unavailable_reason == ""
        assert r.unjudged_days == 0

    def test_offer_scales_down_with_the_bars_actually_received(self):
        r = simulate(_ma_params([100.0] * 30, [100.0] * 10))
        assert "10일선" in r.unavailable_reason
        r2 = simulate(_ma_params([100.0] * 30, [100.0] * 60))
        assert "60일선" in r2.unavailable_reason

    def test_no_number_is_invented_when_nothing_works(self):
        """화면 하한(5일선)도 못 재는 봉 수면 아무 기간도 권하지 않는다(§178)."""
        from app.engine.scheduled_preview import max_judgeable_ma_period

        assert max_judgeable_ma_period(28, 3) is None
        assert max_judgeable_ma_period(26, 200) is None, "봉 수 자체가 모자라면 None"
        r = simulate(_ma_params([100.0] * 25, [100.0] * 3))
        assert "일선까지" not in r.unavailable_reason

    def test_offer_never_exceeds_what_the_screen_accepts(self):
        """화면은 5~120 만 받는다 — 그 밖의 숫자를 권하면 고객이 못 넣는다."""
        from app.engine.scheduled_preview import (
            MA_PERIOD_MAX, MA_PERIOD_MIN, max_judgeable_ma_period,
        )

        for warm, total in [(60, 90), (10, 40), (300, 500), (119, 150)]:
            p = max_judgeable_ma_period(total, warm)
            if p is not None:
                assert MA_PERIOD_MIN <= p <= MA_PERIOD_MAX

    def test_other_indicator_conditions_are_left_alone(self):
        """RSI·MACD·볼린저는 `entry_value` 가 기간이 아니다 — 기간을 권하면 거짓말이다."""
        p = PreviewParams(
            symbol="005930", asset_class="stock", entry_condition_type="rsi_below",
            entry_value=30.0, take_profit_pct=999.0, stop_loss_pct=999.0,
            days=5, candles=_rows([100.0] * 5, "2026-02-01"),
            warmup_candles=_rows([100.0] * 3, "2025-01-01"),
        )
        r = simulate(p)
        assert "일선까지" not in (r.unavailable_reason or "")

    def test_the_offer_reaches_the_customer_through_the_route_note(self, monkeypatch):
        """사유가 화면 `note` 에 그대로 실려 나가야 한다 — 여기서 끊기면 소용없다."""
        import asyncio

        from app.api.routes import scheduled_strategy as ss

        async def _fake(symbol, asset_class, days, warmup=0):
            return (_rows([100.0] * 30, "2026-02-01"),
                    _rows([100.0] * 60, "2025-01-01"), "")

        monkeypatch.setattr(ss, "_preview_real_candles", _fake)
        body = ss.ScheduledStrategyPreviewBody(
            asset_class="stock", symbol="005930", entry_condition_type="ma_cross_up",
            entry_value=120.0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
        out = asyncio.run(ss.preview_scheduled(body, _current=None))
        assert out["data_source"] == "none"
        assert "60일선" in out["note"]
