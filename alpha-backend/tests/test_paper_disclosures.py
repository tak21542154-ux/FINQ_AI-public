"""'실전과 다른 점' 안내 — 문구가 구현과 어긋나지 않는지 지킨다.

★이 테스트의 목적★ 안내문은 코드가 아니라서 조용히 낡는다. 구현이 바뀌었는데
문구가 그대로면 **고객에게 거짓을 말하게 된다.** 실제 구현값(요율·시간표·지원
여부)과 문구를 맞물려 둔다.
"""
from __future__ import annotations

import pytest

from app.services.paper_disclosures import differences
from app.services.paper_trading_service import MARKETS


class TestCoverage:
    @pytest.mark.parametrize("market", sorted(MARKETS.keys()))
    def test_every_market_has_disclosures(self, market):
        """자산군을 새로 열면 안내도 함께 써야 한다."""
        d = differences(market)
        assert d["items"], f"{market} 안내가 비어 있다"
        assert d["market"] == market

    @pytest.mark.parametrize("market", sorted(MARKETS.keys()))
    def test_items_are_well_formed(self, market):
        for it in differences(market)["items"]:
            assert it["title"].strip(), "제목이 비어 있다"
            assert it["detail"].strip(), "설명이 비어 있다"

    def test_unknown_market_gets_common_only(self):
        """모르는 자산군에 없는 사실을 지어내지 않는다."""
        d = differences("nonexistent")
        assert d["items"]
        assert all("펀딩비" not in i["title"] for i in d["items"])


class TestMatchesImplementation:
    def test_futures_mentions_funding_fee(self):
        """★펀딩비를 반영하지 않는다★ 구현에 펀딩비 계산이 없으므로 밝혀야 한다.

        나중에 펀딩비를 넣게 되면 이 테스트가 실패하고, 그때 문구를 고치게 된다.
        """
        from app.engine import paper_account

        src = paper_account.__file__
        with open(src, encoding="utf-8") as f:
            body = f.read()
        assert "funding" not in body.lower(), \
            "펀딩비 구현이 생겼다 — '반영되지 않습니다' 안내를 고쳐야 한다"
        titles = [i["title"] for i in differences("futures")["items"]]
        assert any("펀딩비" in t for t in titles)

    # ★실제 시간표를 봐야 한다★ conftest 의 '장중 가정' 픽스처가 session 을
    #   덮으면 schedule 이 '테스트: 장중 가정' 이 되고 next_open 이 None 이 된다.
    @pytest.mark.real_market_hours
    def test_kr_stock_hours_match_market_hours(self):
        """안내에 적힌 정규장 시간이 실제 판정과 같아야 한다."""
        from app.services import market_hours as mh

        sched = mh.session("kr_stock").schedule       # '평일 09:00~15:30 (KST)'
        detail = " ".join(i["title"] + i["detail"]
                          for i in differences("kr_stock")["items"])
        for token in ("09:00", "15:30"):
            assert token in sched and token in detail, f"{token} 이 어긋난다"

    @pytest.mark.real_market_hours
    def test_us_stock_open_times_match(self):
        """서머타임에 따라 22:30 / 23:30 — 둘 다 안내에 있어야 한다."""
        from datetime import datetime, timedelta, timezone

        from app.services import market_hours as mh

        KST = timezone(timedelta(hours=9))
        summer = mh.session("us_stock", datetime(2026, 8, 24, 12, 0, tzinfo=KST))
        winter = mh.session("us_stock", datetime(2026, 12, 2, 12, 0, tzinfo=KST))
        assert summer.next_open.strftime("%H:%M") == "22:30"
        assert winter.next_open.strftime("%H:%M") == "23:30"
        detail = " ".join(i["detail"] for i in differences("us_stock")["items"])
        assert "22:30" in detail and "23:30" in detail

    def test_futures_says_flip_unsupported(self):
        """포지션 뒤집기를 실제로 거부하는지 확인하고, 그 사실을 적었는지 본다."""
        from app.engine.paper_account import PaperAccount
        from app.engine.paper_fill import BookLevel, MarketSnapshot

        acc = PaperAccount(cash=10_000.0, seed_cash=10_000.0, short_supported=True,
                           leverage=3.0, integer_qty=False, amount_decimals=2)
        snap = MarketSnapshot(code="X", last_price=100.0,
                              bids=(BookLevel(100.0, 100.0),),
                              asks=(BookLevel(100.0, 100.0),), source="t")
        acc.place_order(code="X", side="sell", qty=1.0, snapshot=snap, order_type="시장가")
        r = acc.place_order(code="X", side="buy", qty=5.0, snapshot=snap, order_type="시장가")
        assert r["ok"] is False and "뒤집" in r["reason"]
        titles = [i["title"] for i in differences("futures")["items"]]
        assert any("뒤집기" in t for t in titles)


class TestCompliance:
    @pytest.mark.parametrize("market", sorted(MARKETS.keys()))
    def test_no_advice_language(self, market):
        """★차이만 적는다★ 권유·조언이 섞이면 투자자문이 된다."""
        banned = ("추천", "권장합니다", "하세요", "유리합니다", "수익을 보장",
                  "안전합니다", "매수하", "매도하시")
        blob = " ".join(i["title"] + " " + i["detail"]
                        for i in differences(market)["items"])
        for w in banned:
            assert w not in blob, f"{market} 안내에 '{w}' 가 들어 있다"

    @pytest.mark.parametrize("market", sorted(MARKETS.keys()))
    def test_no_forbidden_term(self, market):
        """컴플라이언스: '자동매매' 는 쓰지 않는다 — '시스템 트레이딩'."""
        blob = " ".join(i["title"] + " " + i["detail"]
                        for i in differences(market)["items"])
        assert "자동매매" not in blob
