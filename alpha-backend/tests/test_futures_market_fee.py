"""`/api/futures/ticker` 가 함께 싣는 **공시 요율** — 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′.

이 값이 PC 코인 주문패널의 [10/25/50/100%] 매수 수량을 정한다. 지어낸 수가
한 개라도 새어 나가면 고객 주문이 「잔액 부족」으로 되돌아오므로, **모르는 회에는
`None`** 이라는 것을 여기서 못박는다(§178).
"""
from app.api.routes.futures import market_fee


def test_공시_요율을_그대로_읽는다():
    # 실측(2026-09-06, 인증 없는 공개 API): 바이낸스 현물 BTC/USDT 테이커 0.001
    markets = {"BTC/USDT": {"taker": 0.001, "maker": 0.001}}
    assert market_fee(markets, "BTC/USDT") == {"taker": 0.001, "maker": 0.001}


def test_마켓마다_다른_요율을_뭉개지_않는다():
    # 같은 실측: 바이낸스 현물 활성 2,154개가 0.1%(1,362) / 0.05%(792) 로 갈린다.
    markets = {"BTC/USDT": {"taker": 0.001}, "XYZ/USDT": {"taker": 0.0005}}
    assert market_fee(markets, "BTC/USDT")["taker"] == 0.001
    assert market_fee(markets, "XYZ/USDT")["taker"] == 0.0005


def test_모르는_회에는_지어내지_않는다():
    assert market_fee(None, "BTC/USDT") == {"taker": None, "maker": None}
    assert market_fee({}, "BTC/USDT") == {"taker": None, "maker": None}
    assert market_fee({"BTC/USDT": None}, "BTC/USDT") == {"taker": None, "maker": None}
    assert market_fee({"BTC/USDT": {}}, "BTC/USDT") == {"taker": None, "maker": None}
    assert market_fee({"BTC/USDT": {"taker": None}}, "BTC/USDT")["taker"] is None


def test_비율이_아닌_값은_버린다():
    # 1 이상·음수는 우리가 읽은 칸이 요율 칸이 아니라는 뜻이다.
    for bad in (-0.001, 1, 1.5, "0.1%", True, float("nan")):
        assert market_fee({"S": {"taker": bad}}, "S")["taker"] is None


def test_0퍼센트_면제_마켓은_공시값이다():
    assert market_fee({"S": {"taker": 0}}, "S")["taker"] == 0.0


def test_문자열로_온_요율도_읽는다():
    assert market_fee({"S": {"taker": "0.001"}}, "S")["taker"] == 0.001
