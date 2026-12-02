"""예약매매 미리보기가 **실일봉을 못 받으면 난수 손익을 내주던 것** 회귀 (2026-08-28).

근거(수정 전 실측 — `_preview_real_candles` → `simulate` 직접 호출):
  stock / 999999(없는 종목코드) · price_below 340 · days=30 →
    entry_hit=True · entered_at=2026-07-29 · exit_price=346.8 ·
    exit_reason=take_profit · pnl_pct=+2.00 · daily 30봉.
  us_stock / ZZZZQQ 도 같은 +2.00%. 둘 다 실일봉 실패 사유는
  "차트 데이터를 가져오지 못했습니다." 였는데 그 사유는 note 한 줄로만 달리고
  **숫자는 그대로 나갔다.**

  직전 회차(`90750254`)가 닫은 것은 `kr_futures`·`kr_options` **자산군 하나**다.
  mock 낙하의 조건은 자산군이 아니라 '실일봉 실패' 라, 상장폐지·거래정지 종목,
  업비트에서 사라진 마켓, 시세 소스가 잠깐 죽은 순간이 전부 같은 길로 남아 있었다.

고정하는 계약 셋:
  ① 실일봉을 못 받으면 숫자를 하나도 내지 않는다(`data_source='none'`).
  ② 실일봉을 받으면 **아무것도 달라지지 않는다** — 되던 미리보기를 뺏지 않는다.
  ③ 사유는 지표 조건과 **같은 자리**(`unavailable_reason`)로 나간다 — 구버전
     데스크톱·폰이 이미 읽는 필드다. 새 필드를 만들면 못 읽는다.
"""

import asyncio

import pytest

from app.api.routes import scheduled_strategy as ss
from app.api.routes.scheduled_strategy import (
    ScheduledStrategyPreviewBody,
    preview_scheduled,
)

#: 실일봉 조회가 실패했을 때 `_preview_real_candles` 가 돌려주던 실제 값.
FAIL_REASON = "차트 데이터를 가져오지 못했습니다."


def _preview(**kw):
    body = ScheduledStrategyPreviewBody(**kw)
    return asyncio.run(preview_scheduled(body, _current=None))


def _price_body(asset_class, symbol, entry="price_below", value=340.0):
    return dict(
        asset_class=asset_class, symbol=symbol,
        entry_condition_type=entry, entry_value=value,
        take_profit_pct=2.0, stop_loss_pct=1.5, days=30,
    )


@pytest.fixture
def candles_fail(monkeypatch):
    """실일봉 조회가 실패하는 상황(없는 종목코드·상장폐지·시세 소스 다운)."""
    async def _fail(symbol, asset_class, days, warmup=0):
        return [], [], FAIL_REASON
    monkeypatch.setattr(ss, "_preview_real_candles", _fail)


def _rows(n, start=100.0):
    return [
        {"date": f"2026-08-{i + 1:02d}", "open": start, "high": start * 1.01,
         "low": start * 0.99, "close": start}
        for i in range(n)
    ]


@pytest.fixture
def candles_ok(monkeypatch):
    """실일봉이 정상으로 오는 상황 — 여기서는 아무것도 달라지면 안 된다."""
    async def _ok(symbol, asset_class, days, warmup=0):
        return _rows(30), [], ""
    monkeypatch.setattr(ss, "_preview_real_candles", _ok)


class TestNoFabricatedNumbers:
    """① 실일봉을 못 받으면 숫자를 하나도 내지 않는다."""

    @pytest.mark.parametrize("ac,sym", [
        ("stock", "999999"),        # 없는/상장폐지 국내 종목코드
        ("us_stock", "ZZZZQQ"),     # FDR 이 못 주는 해외 티커
        ("crypto", "KRW-BTC"),      # 업비트 시세가 잠깐 죽은 순간
        ("futures", "BTC/USDT"),    # 운영에서 바이낸스가 막힌 순간
    ])
    def test_price_condition_returns_reason_not_a_profit(self, candles_fail, ac, sym):
        d = _preview(**_price_body(ac, sym))
        # 수정 전에는 여기가 'mock' 이었고 아래 숫자가 전부 채워져 나갔다.
        assert d["data_source"] == "none"
        assert d["unavailable_reason"]
        assert d["entry_hit"] is False
        assert d["pnl_pct"] == 0
        assert d["exit_reason"] in ("", None)
        assert d["entry_price"] in (0, None)
        assert d["exit_price"] in (0, None)
        # 차트도 지어내지 않는다 — 수정 전에는 난수 30봉이 실려 나갔다.
        assert d["daily"] == []
        assert d["candles_count"] == 0

    @pytest.mark.parametrize("entry,value", [
        ("price_below", 340.0),
        ("price_above", 340.0),
        ("market", 0.0),   # 즉시 진입 — 값을 안 쓰는 조건도 같은 길이었다
    ])
    def test_every_price_entry_is_covered(self, candles_fail, entry, value):
        d = _preview(**_price_body("stock", "999999", entry, value))
        assert d["data_source"] == "none"
        assert d["entry_hit"] is False

    def test_reason_reaches_old_clients(self, candles_fail):
        """③ 구버전 화면이 그대로 찍는 자리로 나간다."""
        d = _preview(**_price_body("stock", "999999"))
        assert "미리보기를 낼 수 없습니다" in d["note"]
        # 실패 사유도 함께 — 지표 조건이 이미 쓰던 것과 같은 형식이다.
        assert FAIL_REASON in d["note"]

    def test_note_no_longer_advertises_mock(self, candles_fail):
        """'실제 시세가 아닙니다 … mock 시뮬레이션입니다' 안내문에 숫자를 붙여
        내보내지 않는다 — 경고를 달아 보여주면 고객은 결국 숫자를 읽는다."""
        d = _preview(**_price_body("stock", "999999"))
        assert "mock" not in d["note"]


class TestWorkingPreviewIsUntouched:
    """② 되던 미리보기를 뺏지 않는다."""

    @pytest.mark.parametrize("ac,sym", [
        ("stock", "005930"),
        ("us_stock", "AAPL"),
        ("crypto", "KRW-BTC"),
        ("spot", "BTC/USDT"),
        ("futures", "BTC/USDT"),
    ])
    def test_real_candles_still_produce_a_result(self, candles_ok, ac, sym):
        d = _preview(**_price_body(ac, sym))
        assert d["data_source"] == "real"
        assert d["candles_count"] == 30
        assert d["daily"]
        assert "실제 일봉" in d["note"]
