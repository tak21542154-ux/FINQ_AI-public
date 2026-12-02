"""ScheduledStrategy 사전 시뮬레이션 테스트 (v10.5 — 2026-05-14)."""
import pytest
from fastapi.testclient import TestClient

import main
from app.engine.scheduled_preview import (
    PreviewParams,
    gen_mock_candles,
    preview_to_dict,
    simulate,
)

client = TestClient(main.app)


def test_gen_mock_candles_shape():
    candles = gen_mock_candles(100.0, days=30, seed=42)
    assert len(candles) == 30
    for c in candles:
        for k in ("date", "open", "high", "low", "close"):
            assert k in c
        assert c["high"] >= c["close"] or c["high"] >= c["open"]
        assert c["low"] <= c["close"] or c["low"] <= c["open"]


def test_simulate_market_entry():
    """market 진입 — 첫째 날부터 즉시 진입."""
    p = PreviewParams(
        symbol="TEST",
        asset_class="stock",
        entry_condition_type="market",
        entry_value=0,
        take_profit_pct=999,
        stop_loss_pct=999,
        base_price=100.0,
        days=10,
    )
    r = simulate(p)
    assert r.entry_hit
    assert r.entered_at is not None


def test_simulate_price_below_high_entry():
    """price_below — 임계가 매우 높으면 첫날 저가에서도 hit."""
    p = PreviewParams(
        symbol="TEST",
        asset_class="stock",
        entry_condition_type="price_below",
        entry_value=10_000.0,    # 비현실적으로 높은 임계 → 무조건 hit
        take_profit_pct=2.0,
        stop_loss_pct=1.5,
        base_price=100.0,
        days=10,
    )
    r = simulate(p)
    assert r.entry_hit


def test_simulate_unreachable_entry():
    """price_below — 임계가 매우 낮으면 거의 미진입."""
    p = PreviewParams(
        symbol="TEST",
        asset_class="stock",
        entry_condition_type="price_below",
        entry_value=0.001,
        take_profit_pct=2.0,
        stop_loss_pct=1.5,
        base_price=100.0,
        days=30,
    )
    r = simulate(p)
    # 0.001 까지 떨어질 확률 0 — 진입 안 함
    assert not r.entry_hit


def test_preview_to_dict_keys():
    p = PreviewParams(
        symbol="X",
        asset_class="stock",
        entry_condition_type="market",
        entry_value=0,
        take_profit_pct=2.0,
        stop_loss_pct=1.5,
        base_price=100.0,
        days=10,
    )
    d = preview_to_dict(simulate(p))
    for k in (
        "entry_hit", "entered_at", "entry_price", "exited", "exit_reason",
        "pnl_pct", "max_drawdown_pct", "days_in_position", "daily",
    ):
        assert k in d


def test_api_preview_requires_auth():
    """미리보기 엔드포인트는 인증 필요 (트래픽 제어)."""
    r = client.post("/api/strategies/scheduled/preview", json={
        "asset_class": "stock", "symbol": "005930",
        "entry_condition_type": "market", "entry_value": 0,
        "take_profit_pct": 2, "stop_loss_pct": 1.5,
    })
    assert r.status_code in (401, 403)


def test_api_preview_rejects_invalid_asset_class():
    r = client.post("/api/strategies/scheduled/preview", json={
        "asset_class": "invalid", "symbol": "X",
        "entry_condition_type": "market", "entry_value": 0,
        "take_profit_pct": 2, "stop_loss_pct": 1.5,
    })
    # 422 = pydantic validation, 401/403 = auth (먼저 거부될 수도)
    assert r.status_code in (401, 403, 422)


# ── 실일봉 시뮬레이션 (2026-08-26) ─────────────────────────────────────────
#
# 미리보기는 여태 심볼을 **시드로만** 쓰는 난수 시계열이었다. 5자산군 일봉이
# 모두 열린 뒤로 실제 시세로 돌린다. 여기서 고정하는 계약은 두 가지다 —
# ① 실일봉이 있으면 그것을 쓴다(난수로 덮어쓰지 않는다)
# ② 어느 쪽을 썼는지 응답이 반드시 말한다(§178). 난수 손익을 실제처럼 보여주면
#    고객은 그 숫자를 믿고 등록을 누른다.

def _real_rows(closes, date0="2026-01-01"):
    from datetime import date, timedelta
    d0 = date.fromisoformat(date0)
    return [
        {"date": (d0 + timedelta(days=i)).isoformat(),
         "open": c, "high": c * 1.01, "low": c * 0.99, "close": c}
        for i, c in enumerate(closes)
    ]


def _params(**kw):
    base = dict(symbol="005930", asset_class="stock", entry_condition_type="market",
                entry_value=0.0, take_profit_pct=2.0, stop_loss_pct=1.5,
                base_price=100.0, days=5)
    base.update(kw)
    return PreviewParams(**base)


def test_simulate_uses_real_candles_when_given():
    """실일봉을 넘기면 그 값 그대로 돈다 — mock 으로 덮지 않는다."""
    rows = _real_rows([1000, 1010, 1020, 1030, 1040])
    d = preview_to_dict(simulate(_params(candles=rows)))
    assert d["data_source"] == "real"
    assert d["candles_count"] == 5
    assert d["first_date"] == "2026-01-01" and d["last_date"] == "2026-01-05"
    # 시장가 진입 = 첫 봉 시가. mock 이었다면 base_price(100) 근처였을 것이다.
    assert d["entry_price"] == 1000.0


def test_simulate_falls_back_to_mock_and_says_so():
    """실일봉이 없으면 mock 이되 `data_source` 가 그것을 밝힌다."""
    d = preview_to_dict(simulate(_params(candles=None)))
    assert d["data_source"] == "mock"
    assert d["first_date"] == "" and d["last_date"] == ""


@pytest.mark.parametrize("bad", [
    [],                                   # 빈 배열
    [{"date": "2026-01-01", "open": 1, "high": 1, "low": 1, "close": 1}],  # 1봉
])
def test_simulate_rejects_too_few_real_candles(bad):
    """1봉으로는 시뮬레이션이 성립하지 않는다 — 조용히 실데이터라고 말하지 않는다."""
    assert preview_to_dict(simulate(_params(candles=bad)))["data_source"] == "mock"


def test_simulate_drops_zero_priced_candles():
    """0 이하 봉은 버린다 — 그대로 넣으면 손익이 -100% 로 조작된다."""
    rows = _real_rows([1000, 1010, 1020])
    rows[1] = {**rows[1], "close": 0.0}
    r = simulate(_params(candles=rows))
    assert r.data_source == "real"
    assert len(r.candles) == 2
    assert all(c["close"] > 0 for c in r.candles)


def test_preview_route_marks_real_data(monkeypatch):
    """라우트가 실일봉을 받으면 note 가 mock 이라고 말하면 안 된다."""
    import asyncio

    from app.api.routes import scheduled_strategy as ss

    rows = _real_rows([1000, 1010, 1020, 1030])

    async def _fake(symbol, asset_class, days, warmup=0):
        return rows, [], ""

    monkeypatch.setattr(ss, "_preview_real_candles", _fake)
    body = ss.ScheduledStrategyPreviewBody(
        asset_class="stock", symbol="005930", entry_condition_type="market",
        entry_value=0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
    d = asyncio.run(ss.preview_scheduled(body, _current=None))
    assert d["data_source"] == "real"
    assert "mock" not in d["note"]
    assert "실제 일봉 4봉" in d["note"]


def test_preview_route_refuses_when_no_real_candles(monkeypatch):
    """실일봉을 못 받았으면 **숫자를 내지 않고** 사유만 말한다.

    ★계약이 바뀌었다(2026-08-28)★ 여기는 원래 `data_source == 'mock'` 과
    "실제 시세가 아닙니다 …" note 를 못 박고 있었다. 그 계약은 경고 한 줄을
    달아 두면 난수 손익을 내보내도 된다는 뜻이었는데, 고객은 결국 숫자를
    읽는다 — 없는 종목코드(stock/999999)로 실측한 응답이
    `entry_hit=True · 7/29 진입 · take_profit · +2.00% · daily 30봉` 이었다.
    신버전 화면 둘 다 이미 `data_source !== 'real'` 이면 숫자를 버리므로,
    그 숫자를 그리는 것은 아직 업데이트를 못 받은 앱뿐이다(§178).
    전체 회귀는 `test_scheduled_preview_mock_fallback.py`.
    """
    import asyncio

    from app.api.routes import scheduled_strategy as ss

    async def _fake(symbol, asset_class, days, warmup=0):
        return [], [], "일봉 조회에 실패했습니다"

    monkeypatch.setattr(ss, "_preview_real_candles", _fake)
    body = ss.ScheduledStrategyPreviewBody(
        asset_class="stock", symbol="005930", entry_condition_type="market",
        entry_value=0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
    d = asyncio.run(ss.preview_scheduled(body, _current=None))
    assert d["data_source"] == "none"
    assert d["note"].startswith("미리보기를 낼 수 없습니다")
    assert "일봉 조회에 실패했습니다" in d["note"]
    assert d["entry_hit"] is False
    assert d["pnl_pct"] == 0
    assert d["daily"] == []


# ── 지표 진입 조건 미리보기 (2026-08-26) ─────────────────────────────────
#
# 여태 `/preview` 는 price_below|price_above|market 만 받아, 등록 화면이 제공하는
# 지표 조건(RSI·MACD·이평·볼린저)을 고른 고객은 **등록해 봐야 알았다.**
# 여기서 고정하는 계약은 셋이다 —
#   ① 지표 조건도 실일봉으로 판정한다
#   ② 실일봉이 없으면 mock 으로 떨어지지 않고 **판정 불가**라고 말한다(§178)
#   ③ 판정 기준은 실시간 엔진(`_entry_met`)과 같다

def _ind_params(entry_type, closes, warmup_closes=None, **kw):
    base = dict(
        symbol="005930", asset_class="stock", entry_condition_type=entry_type,
        entry_value=0.0, take_profit_pct=999.0, stop_loss_pct=999.0, days=len(closes),
        candles=_real_rows(closes, "2026-02-01"),
        warmup_candles=_real_rows(warmup_closes or [], "2025-01-01"),
    )
    base.update(kw)
    return PreviewParams(**base)


def _dip_shape() -> list[float]:
    """상승 → 급락 → 반등. 볼린저 하단 터치와 MACD 골든크로스가 둘 다 나오는 모양."""
    v = [1.0 + 0.004 * i for i in range(40)]
    for i in range(8):
        v.append(v[-1] * (1 - 0.03 * (i + 1)))
    for i in range(12):
        v.append(v[-1] * (1 + 0.01 * (i + 1)))
    return v


class TestIndicatorEntryPreview:
    def test_rsi_below_enters_on_oversold_bar(self):
        """줄곧 떨어지는 시계열이면 RSI 가 임계 아래로 내려가 진입한다."""
        closes = [100 - i for i in range(40)]
        r = simulate(_ind_params("rsi_below", closes, entry_value=30.0))
        assert r.data_source == "real"
        assert r.entry_hit, "40봉 연속 하락인데 RSI≤30 진입이 안 걸렸다"
        # 진입가는 그 봉의 **종가** — 일중 저가로 사면 미래를 보고 산 것이 된다.
        idx = [d.date for d in r.daily].index(r.entered_at)
        assert r.entry_price == pytest.approx(closes[idx])

    def test_rsi_below_no_signal_is_a_normal_result(self):
        """신호가 없으면 '판정 불가'가 아니라 진입 미달성이다 — 둘을 섞지 않는다."""
        closes = [100 + i for i in range(40)]      # 줄곧 상승 → RSI 높음
        r = simulate(_ind_params("rsi_below", closes, entry_value=5.0))
        assert r.data_source == "real"
        assert not r.entry_hit
        assert r.unavailable_reason == ""

    def test_warmup_candles_are_not_simulated_or_shown(self):
        """워밍업 봉은 지표 계산에만 쓰고 화면·시뮬레이션에는 안 들어간다."""
        warm = [100 - i for i in range(40)]        # 60→100 하락 구간
        window = [60 - i for i in range(5)]
        r = simulate(_ind_params("rsi_below", window, warm, entry_value=30.0))
        assert len(r.daily) == len(window)
        assert r.daily[0].date == "2026-02-01"     # 워밍업 날짜(2025-)가 안 섞였다
        assert r.entry_hit, "워밍업이 있으면 첫 봉부터 RSI 판정이 된다"
        assert r.entered_at == "2026-02-01"

    def test_without_warmup_early_bars_cannot_signal(self):
        """워밍업이 없으면 같은 구간이 신호를 못 낸다 — 그래서 라우트가 앞봉을 받는다."""
        window = [60 - i for i in range(5)]
        r = simulate(_ind_params("rsi_below", window, None, entry_value=30.0))
        assert r.data_source == "none"
        assert "26봉" in r.unavailable_reason

    def test_ma_cross_up_uses_entry_value_as_long_period(self):
        """이평 골든크로스 — entry_value 는 가격이 아니라 장기 MA 기간이다."""
        closes = [100.0] * 30 + [100 + i * 3 for i in range(1, 11)]
        r = simulate(_ind_params("ma_cross_up", closes, entry_value=20.0))
        assert r.data_source == "real"
        assert r.entry_hit

    def test_macd_cross_up_runs_on_real_candles(self):
        # 상승 → 하락 → 상승. 시그널선이 정의된 **한참 뒤에** 골든크로스가 오도록
        # 만든다 — 크로스가 시그널선 첫 봉과 겹치면 직전 값이 없어 판정이 안 된다
        # (실제 운영에서는 워밍업 140봉이 그 구간을 덮는다).
        closes = (
            [100 + i for i in range(20)]
            + [119 - i * 2 for i in range(1, 21)]
            + [79 + i * 2 for i in range(1, 21)]
        )
        r = simulate(_ind_params("macd_cross_up", closes))
        assert r.data_source == "real"
        assert r.entry_hit

    def test_no_real_candles_is_unavailable_not_mock(self):
        """★지표를 난수 시계열로 판정하지 않는다★ — 없던 신호를 보여주는 짓이다(§178)."""
        p = PreviewParams(
            symbol="005930", asset_class="stock", entry_condition_type="rsi_below",
            entry_value=30.0, take_profit_pct=2.0, stop_loss_pct=1.5,
            base_price=100.0, days=30, candles=None,
        )
        r = simulate(p)
        assert r.data_source == "none"
        assert not r.entry_hit
        assert r.daily == []
        assert "지표" in r.unavailable_reason

    def test_sub_cent_prices_are_judged_not_refused(self):
        """★저가 종목도 판정한다★ 예전에는 지표 모듈이 소수점 2자리로 반올림해
        $0.0000119 짜리 페어의 밴드가 통째로 0 이었고, 미리보기는 판정 자체를
        거부했다. 이제 가격대에 맞춰 반올림하므로(`_price_decimals`) 실일봉이
        있으면 실데이터로 판정한다 — 폴백 사유가 아니라 결과가 나와야 한다."""
        closes = [v * 1.19e-5 for v in _dip_shape()]
        r = simulate(_ind_params("bb_lower", closes))
        assert r.data_source == "real"
        assert not r.unavailable_reason
        assert len(r.daily) == len(closes)
        assert r.entry_hit, "저가 종목 볼린저 하단 터치가 판정되지 않았다"

    def test_sub_cent_verdict_matches_same_shape_at_normal_price(self):
        """★같은 모양이면 가격대가 달라도 같은 판정★ 이것이 이 버그의 정확한 형태다.

        반올림이 2자리로 고정돼 있던 동안 저가 종목은 MACD·볼린저가 전부 ``0.0`` 이라
        골든크로스(``0.0 > 0.0``)도 하단밴드 터치(``price <= 0.0``)도 **영원히
        거짓**이었다 — 고객은 전략을 걸어 두고 발동하지 않는 이유를 알 수 없었다.
        """
        shape = _dip_shape()
        for entry_type in ("bb_lower", "macd_cross_up"):
            hi = simulate(_ind_params(entry_type, [v * 100.0 for v in shape]))
            lo = simulate(_ind_params(entry_type, [v * 1.19e-5 for v in shape]))
            assert hi.entry_hit and lo.entry_hit, f"{entry_type}: 진입이 안 잡혔다"
            assert hi.entered_at == lo.entered_at, f"{entry_type}: 진입일이 다르다"
            assert hi.exit_reason == lo.exit_reason, f"{entry_type}: 청산 사유가 다르다"

    def test_dict_carries_unavailable_reason(self):
        r = simulate(_ind_params("rsi_below", [60 - i for i in range(5)], None,
                                 entry_value=30.0))
        d = preview_to_dict(r)
        assert d["data_source"] == "none"
        assert d["unavailable_reason"]
        assert d["candles_count"] == 0


class TestIndicatorPreviewRoute:
    def test_route_accepts_indicator_entry_types(self, monkeypatch):
        import asyncio

        from app.api.routes import scheduled_strategy as ss

        window = _real_rows([60 - i for i in range(7)], "2026-02-01")
        warm = _real_rows([100 - i for i in range(40)], "2025-01-01")

        seen = {}

        async def _fake(symbol, asset_class, days, warmup=0):
            seen["warmup"] = warmup
            return window, warm, ""

        monkeypatch.setattr(ss, "_preview_real_candles", _fake)
        body = ss.ScheduledStrategyPreviewBody(
            asset_class="stock", symbol="005930", entry_condition_type="rsi_below",
            entry_value=30.0, take_profit_pct=2.0, stop_loss_pct=1.5, days=7)
        d = asyncio.run(ss.preview_scheduled(body, _current=None))
        assert seen["warmup"] > 120, "장기 MA(최대 120봉)를 덮을 워밍업을 받아야 한다"
        assert d["data_source"] == "real"
        assert d["entry_hit"]
        assert "종가" in d["note"], "지표 판정 기준을 note 가 말해야 한다"

    def test_route_says_why_when_it_cannot_judge(self, monkeypatch):
        """실일봉이 없으면 숫자를 내지 않고 사유만 낸다 — '진입 미달성'이 아니다."""
        import asyncio

        from app.api.routes import scheduled_strategy as ss

        async def _fake(symbol, asset_class, days, warmup=0):
            return [], [], "일봉 조회에 실패했습니다"

        monkeypatch.setattr(ss, "_preview_real_candles", _fake)
        body = ss.ScheduledStrategyPreviewBody(
            asset_class="stock", symbol="005930", entry_condition_type="macd_cross_up",
            entry_value=0, take_profit_pct=2.0, stop_loss_pct=1.5, days=30)
        d = asyncio.run(ss.preview_scheduled(body, _current=None))
        assert d["data_source"] == "none"
        assert d["note"].startswith("미리보기를 낼 수 없습니다")
        assert "일봉 조회에 실패했습니다" in d["note"]

    def test_condition_search_entries_still_rejected(self):
        """조건검색 계열은 과거 일봉으로 재현할 수 없다 — 받지 않는다."""
        from pydantic import ValidationError

        from app.api.routes import scheduled_strategy as ss

        with pytest.raises(ValidationError):
            ss.ScheduledStrategyPreviewBody(
                asset_class="stock", symbol="005930",
                entry_condition_type="finq_condition", entry_value=1)


class TestSubCentPricesSurviveTheResponse:
    """1e-4 미만 페어(SHIB/USDT 등)의 가격이 응답 단계에서 지워지지 않는다.

    종전에는 ``round(px, 4)`` 고정이라 0.00001234 가 **0.0** 으로 나갔다.
    화면은 0 을 값 없음으로 보고 ``—`` 를 띄우고(진입가를 못 본다), mock 일봉은
    OHLC 가 통째로 0 이 되어 시뮬레이션이 **0으로 나누며 죽었다.**
    """

    def test_mock_candles_keep_tiny_prices(self):
        candles = gen_mock_candles(0.00001234, days=10, volatility=0.038, seed=7)
        for c in candles:
            assert min(c["open"], c["high"], c["low"], c["close"]) > 0, \
                "저가 코인의 봉이 0 이 되면 안 된다 — 진입가가 0 이 된다"

    def test_tiny_price_preview_does_not_crash_and_shows_prices(self):
        p = PreviewParams(
            symbol="SHIB/USDT", asset_class="spot",
            entry_condition_type="price_below", entry_value=0.00001234,
            take_profit_pct=5.0, stop_loss_pct=3.0, days=30,
            base_price=0.00001234,
        )
        d = preview_to_dict(simulate(p))  # 종전에는 여기서 ZeroDivisionError
        assert d["entry_hit"] is True
        assert d["entry_price"] > 0, "진입가가 0 이면 화면이 '—' 를 띄운다"
        assert d["exit_price"] > 0
        # 진입가와 청산가가 **같은 숫자로 뭉개지지 않아야** 한다.
        assert d["entry_price"] != d["exit_price"]

    def test_normal_prices_unchanged(self):
        """1 이상 가격의 응답은 종전과 한 자리도 다르지 않다(4자리)."""
        from app.engine.scheduled_preview import _round_price

        assert _round_price(71500.0) == 71500.0
        assert _round_price(185.32) == 185.32
        assert _round_price(64250.5) == 64250.5
        assert _round_price(1.234567891) == round(1.234567891, 4)
        # float 잡음은 여전히 사라진다
        assert _round_price(0.1 + 0.2) == 0.3

    def test_missing_price_is_not_invented(self):
        """값이 없으면 만들어 내지 않는다(§178)."""
        from app.engine.scheduled_preview import _round_price

        assert _round_price(0.0) == 0.0
        assert _round_price(None) is None
