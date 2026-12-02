"""계좌 초기화 시드 — 달러 계좌는 초기화가 아예 안 됐다.

★무엇이 틀렸나★ `seed_cash` 기본값이 자산군과 무관하게 10,000,000 이었고 하한이
100,000 이었다. 그래서 달러 계좌(해외주식·글로벌 현물/선물, 시드 $7,000)는
  · 올바른 7,000 을 보내면 하한에 걸려 **422 로 거부**됐고,
  · 안 보내면 **1천만 달러** 계좌가 생겼다(원화 기준값이 그대로 들어갔다).
둘 다 연습 손익을 무의미하게 만든다.
"""
from __future__ import annotations

import pytest

from app.api.routes.paper_trading import ResetRequest
from app.services.paper_trading_service import MARKETS, market_config


def _effective(market: str, seed=None) -> float:
    """라우트가 실제로 쓰는 시드 — 생략하면 자산군 기본값."""
    req = ResetRequest(market=market) if seed is None else \
        ResetRequest(market=market, seed_cash=seed)
    return (float(market_config(market)["seed_cash"])
            if req.seed_cash is None else float(req.seed_cash))


class TestDefaultSeedPerMarket:
    @pytest.mark.parametrize("market", sorted(MARKETS.keys()))
    def test_omitted_seed_uses_market_default(self, market):
        expected = float(MARKETS[market]["seed_cash"])
        assert _effective(market) == expected

    def test_dollar_markets_are_not_given_won_amount(self):
        """★1천만 '달러' 가 생기던 자리★"""
        for m in ("us_stock", "spot", "futures"):
            assert _effective(m) == 7_000.0, f"{m} 시드가 달러 기준이 아니다"

    def test_won_markets_keep_ten_million(self):
        for m in ("kr_stock", "crypto"):
            assert _effective(m) == 10_000_000.0


class TestExplicitSeedAccepted:
    @pytest.mark.parametrize("market", sorted(MARKETS.keys()))
    def test_market_own_seed_passes_validation(self, market):
        """자산군 시드를 그대로 보내도 거부되면 안 된다 — 그게 원래 버그였다."""
        seed = float(MARKETS[market]["seed_cash"])
        assert _effective(market, seed) == seed

    def test_small_dollar_seed_is_allowed(self):
        assert _effective("us_stock", 7_000) == 7_000.0

    @pytest.mark.parametrize("bad", [0, -1])
    def test_non_positive_seed_rejected(self, bad):
        """0 이하는 계좌가 성립하지 않는다."""
        with pytest.raises(Exception):
            ResetRequest(market="kr_stock", seed_cash=bad)

    @pytest.mark.parametrize("market,bad", [
        ("kr_stock", 1), ("kr_stock", 99_999),
        ("us_stock", 1), ("futures", 99),
    ])
    def test_too_small_seed_rejected_per_currency(self, market, bad):
        """★하한을 없애면 안 된다★ 1원짜리 계좌로는 아무것도 못 사고 수익률이
        무한대로 튄다. 예전 하한(100,000)은 원화 기준이라 달러 계좌를 막아버렸다 —
        없애는 게 아니라 통화에 맞추는 것이 답이다."""
        with pytest.raises(Exception):
            ResetRequest(market=market, seed_cash=bad)

    @pytest.mark.parametrize("market,ok", [
        ("kr_stock", 100_000), ("crypto", 100_000),
        ("us_stock", 100), ("spot", 100), ("futures", 100),
    ])
    def test_currency_minimum_is_accepted(self, market, ok):
        assert _effective(market, ok) == float(ok)

    def test_absurd_seed_rejected(self):
        """상한은 남긴다 — 연습이라도 10억을 넘기면 수익률이 무의미해진다."""
        with pytest.raises(Exception):
            ResetRequest(market="kr_stock", seed_cash=1_000_000_001)
