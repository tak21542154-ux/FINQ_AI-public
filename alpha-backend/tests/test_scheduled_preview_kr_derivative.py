"""예약매매 미리보기가 **국내 선물·옵션에 난수 손익을 결과처럼 내주던 것** 회귀 (2026-08-28).

근거(수정 전 실측 — `preview_to_dict(simulate(...))` 직접 호출):
  kr_futures · price_below 340pt · days=30 →
    entry_hit=True · entered_at=2026-07-29 · exit_reason=take_profit ·
    pnl_pct=+2.00 · daily 30봉. **전부 지어낸 숫자**다.
  `PREVIEW_CHART_MARKET` 에 kr_futures·kr_options 가 없어(일봉 소스가 없다)
  `_preview_real_candles` 가 반드시 실패하고, 가격 조건은 그때 mock 으로 떨어진다.
  달려 나가던 사유도 "실일봉 실패: kr_futures 자산군은 일봉 소스가 없습니다" 로
  내부 자산군 토큰이 그대로였고, 잠깐 실패한 것처럼 읽혔다.

고정하는 계약 셋:
  ① 국내 선물·옵션은 숫자를 하나도 내지 않는다(`data_source='none'`).
  ② 사유 문장이 백테스트 미리보기(`_kr_derivative_block_reason`)와 **같다** —
     같은 고객이 문에 따라 다른 말을 들으면 둘 중 하나가 거짓말이다.
  ③ 글로벌 선물·코인·주식은 **막히지 않는다** — 되던 미리보기를 뺏지 않는다.
"""

import asyncio

import pytest

from app.api.routes.backtest_engine import _kr_derivative_block_reason
from app.api.routes.scheduled_strategy import (
    ScheduledStrategyPreviewBody,
    preview_scheduled,
)


def _preview(**kw):
    body = ScheduledStrategyPreviewBody(**kw)
    return asyncio.run(preview_scheduled(body, _current=None))


def _price_body(asset_class, symbol):
    return dict(
        asset_class=asset_class, symbol=symbol,
        entry_condition_type="price_below", entry_value=340.0,
        take_profit_pct=2.0, stop_loss_pct=1.5, days=30,
    )


class TestNoFabricatedNumbers:
    """① 숫자를 하나도 내지 않는다."""

    @pytest.mark.parametrize("ac,sym", [
        ("kr_futures", "101W9000"),
        ("kr_options", "201S3320"),
        # 자산군이 접혀서 오는 클라이언트(마켓 상세는 kr_* 를 'futures' 로 접는다).
        ("futures", "101S3000"),
    ])
    def test_kr_derivative_returns_reason_not_a_profit(self, ac, sym):
        d = _preview(**_price_body(ac, sym))
        assert d["data_source"] == "none"
        assert d["unavailable_reason"]
        # 수정 전에는 여기가 True / +2.00 / 'take_profit' / 30봉 이었다.
        assert d["entry_hit"] is False
        assert d["pnl_pct"] == 0
        assert d["exit_reason"] in ("", None)
        assert d["daily"] == []
        assert d["candles_count"] == 0

    def test_note_says_it_cannot_be_previewed(self):
        d = _preview(**_price_body("kr_futures", "101W9000"))
        assert d["note"].startswith("미리보기를 낼 수 없습니다")
        # 내부 자산군 토큰이 고객 문장에 새어 나가지 않는다.
        assert "kr_futures" not in d["note"]
        assert "mock" not in d["note"]


class TestSameSentenceAsBacktest:
    """② 두 문(백테스트 미리보기 · 예약매매 미리보기)이 같은 말을 한다."""

    @pytest.mark.parametrize("ac,sym", [
        ("kr_futures", "101W9000"),
        ("kr_options", "201S3320"),
        ("futures", "101S3000"),
    ])
    def test_reason_is_byte_identical(self, ac, sym):
        d = _preview(**_price_body(ac, sym))
        assert d["unavailable_reason"] == _kr_derivative_block_reason(ac, sym)

    def test_the_sentence_still_tells_the_customer_it_is_not_the_symbol(self):
        d = _preview(**_price_body("kr_futures", "101W9000"))
        assert "다른 월물로" in d["unavailable_reason"]


class TestDoesNotBlockWhatWorked:
    """③ 되던 자산군은 그대로 간다 — 막는 쪽으로 넘기지 않는다."""

    @pytest.mark.parametrize("ac,sym", [
        ("futures", "BTC/USDT"),      # 글로벌 선물
        ("spot", "ETH/USDT"),         # 글로벌 현물
        ("crypto", "KRW-BTC"),        # 코인 원화마켓
        ("stock", "005930"),          # 국내주식
        ("us_stock", "AAPL"),         # 해외주식
    ])
    def test_other_asset_classes_are_not_blocked(self, ac, sym):
        # 시세 조달은 네트워크에 달렸으므로 결과는 보지 않는다 —
        # **국내 파생 사유로 막히지 않았다**는 것만 고정한다.
        assert _kr_derivative_block_reason(ac, sym) is None
