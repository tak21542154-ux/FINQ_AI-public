"""체결·접수 텔레그램 알림이 **고객이 읽을 수 있는 값**을 보내는가.

★회귀를 '자릿수'가 아니라 '고객이 잘못 읽는가'로 고정한다★
수정 전 실측(2026-08-27):

    업비트 0.003 BTC 매수        → "수량 0주 / 금액 0원"    (체결됐는데 0)
    미국주식 AAPL @ $189.42      → "가격 189원"             (통화가 틀리다)
    글로벌선물 0.5 ETH @ $3,214.55 → "수량 0주 / 금액 0원"

원인 두 가지 — ① 알림 문구가 '원'·'주' 를 하드코딩했다.
② 호출부(`instances` 라우터)가 체결수량을 `int()` 로 잘랐다(0.003 → 0).
"""
import re

import pytest

from app.services import trade_telegram_notifier as N


def plain(msg: str) -> str:
    """HTML 태그를 걷어낸 본문 — 고객이 텔레그램에서 실제로 읽는 글자."""
    return re.sub(r"<[^>]*>", "", msg)


def line(msg: str, label: str) -> str:
    for ln in plain(msg).splitlines():
        if label in ln:
            return ln
    raise AssertionError(f"'{label}' 줄이 없다:\n{plain(msg)}")


def exec_msg(**kw):
    base = dict(side="buy", stock_name="X", stock_code="X", qty=1, price=1000.0)
    base.update(kw)
    if "total_amount" not in base:
        base["total_amount"] = base["price"] * base["qty"]
    return N._format_execution_msg(**base)


class TestQtyIsNotZero:
    """★체결된 주문이 '0' 으로 통지되면 안 된다★"""

    @pytest.mark.parametrize("ac,qty", [
        ("crypto", 0.003),
        ("spot", 0.5),
        ("futures", 0.00000012),
    ])
    def test_소수_수량이_0_이_되지_않는다(self, ac, qty):
        got = line(exec_msg(asset_class=ac, qty=qty), "수량")
        assert "0개" != got.split(":")[1].strip()
        assert str(qty).rstrip("0") in got or f"{qty:.8f}".rstrip("0") in got

    def test_지수표기가_나가지_않는다(self):
        got = line(exec_msg(asset_class="futures", qty=0.00000012), "수량")
        assert "e-" not in got, got

    def test_소수_수량_금액도_0_이_아니다(self):
        msg = exec_msg(asset_class="crypto", qty=0.003, price=95_000_000.0)
        assert "285,000원" in line(msg, "금액")


class TestUnitMatchesAssetClass:
    @pytest.mark.parametrize("ac", ["stock", "kr_stock", "us_stock", "kr_futures"])
    def test_정수_자산군은_주(self, ac):
        assert line(exec_msg(asset_class=ac, qty=10), "수량").endswith("주")

    @pytest.mark.parametrize("ac", ["crypto", "spot", "futures"])
    def test_소수_자산군은_개(self, ac):
        assert line(exec_msg(asset_class=ac, qty=0.5), "수량").endswith("개")


class TestCurrencyMatchesAssetClass:
    @pytest.mark.parametrize("ac", ["us_stock", "spot", "futures"])
    def test_달러_자산군은_원이_아니다(self, ac):
        msg = exec_msg(asset_class=ac, qty=1, price=189.42, total_amount=189.42)
        assert "$189.42" in line(msg, "가격")
        assert "원" not in line(msg, "가격")
        assert "$189.42" in line(msg, "금액")

    @pytest.mark.parametrize("ac", ["stock", "kr_stock", "crypto", "kr_options"])
    def test_원화_자산군은_원(self, ac):
        msg = exec_msg(asset_class=ac, qty=1, price=71_200.0, total_amount=71_200.0)
        assert "71,200원" in line(msg, "가격")
        assert "$" not in line(msg, "가격")

    def test_달러_손실은_부호가_통화기호_앞(self):
        msg = exec_msg(asset_class="futures", qty=0.5, price=3214.55,
                       total_amount=1607.275, profit=-12.3456, profit_rate=-0.77)
        assert "-$12.35" in line(msg, "수익")


class TestNoRegressionForKrStock:
    """★국내주식은 한 글자도 바뀌면 안 된다★ 배선을 넣었다고 주식이 '개' 가 되거나
    금액 표기가 달라지면 지금까지 잘 받던 고객의 알림이 망가진다."""

    def test_국내주식_체결_문구(self):
        msg = plain(exec_msg(asset_class="stock", side="sell", stock_name="삼성전자",
                             stock_code="005930", qty=10, price=71_200.0,
                             total_amount=712_000.0, profit=31_000.0, profit_rate=4.55))
        assert "💰 가격: 71,200원" in msg
        assert "📊 수량: 10주" in msg
        assert "💵 금액: 712,000원" in msg
        assert "📈 수익: +31,000원 (+4.55%)" in msg

    def test_자산군을_모르면_예전_그대로_원화_정수(self):
        msg = plain(exec_msg(qty=3, price=1000.0, total_amount=3000.0))
        assert "📊 수량: 3주" in msg
        assert "💵 금액: 3,000원" in msg

    def test_처음_보는_자산군도_같다(self):
        assert "주" in line(exec_msg(asset_class="bond", qty=3), "수량")


class TestUnitsTable:
    @pytest.mark.parametrize("ac,expect", [
        ("crypto", ("KRW", False)),
        ("us_stock", ("USD", True)),
        ("spot", ("USD", False)),
        ("futures", ("USD", False)),
        ("stock", ("KRW", True)),
        ("US_STOCK", ("USD", True)),   # 대소문자
        (None, ("KRW", True)),
        ("", ("KRW", True)),
    ])
    def test_units_for(self, ac, expect):
        assert N.units_for(ac) == expect


class TestAcceptedMsgAlsoCarriesUnits:
    """접수 알림은 통화·단위가 아예 없어 "주문가: 189" 로 나갔다."""

    def test_달러_접수는_달러로(self, monkeypatch):
        sent = {}
        monkeypatch.setattr(N, "_resolve_chat_id", lambda uid: "1")
        monkeypatch.setattr(N, "_send_sync", lambda cid, t: sent.setdefault("t", t) or True)
        N.notify_trade_accepted(user_id=1, side="buy", stock_name="AAPL",
                                stock_code="AAPL", qty=10, price=189.42,
                                asset_class="us_stock")
        assert "$189.42" in line(sent["t"], "주문가")
        assert "10주" in line(sent["t"], "수량")

    def test_코인_접수_수량은_잘리지_않는다(self, monkeypatch):
        sent = {}
        monkeypatch.setattr(N, "_resolve_chat_id", lambda uid: "1")
        monkeypatch.setattr(N, "_send_sync", lambda cid, t: sent.setdefault("t", t) or True)
        N.notify_trade_accepted(user_id=1, side="buy", stock_name="BTC",
                                stock_code="KRW-BTC", qty=0.003, price=95_000_000.0,
                                asset_class="crypto")
        assert "0.003개" in line(sent["t"], "수량")

    def test_시장가는_가격을_지어내지_않는다(self, monkeypatch):
        sent = {}
        monkeypatch.setattr(N, "_resolve_chat_id", lambda uid: "1")
        monkeypatch.setattr(N, "_send_sync", lambda cid, t: sent.setdefault("t", t) or True)
        N.notify_trade_accepted(user_id=1, side="buy", stock_name="BTC",
                                stock_code="KRW-BTC", qty=0.003, price=0,
                                asset_class="crypto")
        assert "시장가" in line(sent["t"], "주문가")


class TestCallSitePassesRawQty:
    """★배선이 빠지면 위 회귀가 전부 통과해도 고객은 그대로 '0' 을 받는다★
    라우터가 체결수량을 `int()` 로 자르지 않고 자산군을 함께 넘기는지 본다."""

    def test_instances_라우터가_수량을_자르지_않는다(self):
        import inspect

        from app.api.routes import instances

        src = inspect.getsource(instances)
        i = src.index("notify_trade_execution(")
        block = src[i:i + 400]
        assert "qty=int(_filled)" not in block
        assert "qty=_filled" in block
        assert "asset_class=ac" in block

    def test_instances_라우터가_접수도_같이_넘긴다(self):
        import inspect

        from app.api.routes import instances

        src = inspect.getsource(instances)
        i = src.index("notify_trade_accepted(")
        block = src[i:i + 400]
        assert "qty=int(qty)" not in block
        assert "asset_class=ac" in block


class TestMoneyFormatterIsOneRuleset:
    """계좌 안내문(`paper_account._fmt`)과 알림이 같은 한 벌을 쓴다."""

    def test_계좌와_알림이_같은_형식(self):
        from app.engine.paper_account import PaperAccount
        from app.engine.paper_fill import format_money

        acc = PaperAccount(cash=1000.0)
        acc.currency = "USD"
        assert acc._fmt(6921.07) == format_money(6921.07, "USD") == "$6,921.07"
        acc.currency = "KRW"
        assert acc._fmt(6921.07) == format_money(6921.07, "KRW") == "6,921원"

    def test_1원_미만도_0_으로_뭉개지_않는다(self):
        from app.engine.paper_fill import format_money

        assert format_money(0.42, "KRW") == "0.42원"
        assert format_money(0.000005, "USD") == "$0.000005"
