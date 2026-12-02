"""조건검색이 **내 보유종목**을 스캔 대상으로 삼을 수 있어야 한다.

★고객이 못 하던 일★
    조건검색 스캔 대상은 '거래대금 상위'와 '내 관심종목' 둘뿐이었다.
    지금 들고 있는 종목에 조건식을 걸 방법이 없어서 "보유 중인 것 가운데
    RSI 70 넘은 게 있나"(청산 판단)를 물을 수 없었다. 관심종목과 보유종목은
    다른 목록이다 — 판 종목이 관심목록에 남아 있고, 산 종목이 없기도 하다.

★함정 두 개를 여기서 고정한다★
  ① 보유 목록을 얻겠다고 `/api/paper-trading/portfolio`(= `get_portfolio`)를
     부르면 안 된다. 그 경로는 조회하면서 만료 주문을 정리하고 대기 주문을
     체결시킨 뒤 `newly_filled` 를 돌려주는데, 그것을 화면에 띄우는 곳은
     모의투자 화면 하나뿐이다. 조건검색이 같은 함수를 부르면 **체결 알림을
     삼켜** 고객이 자기 지정가 주문 체결을 영영 모르게 된다.
  ② `load_account`/`_row` 도 부르면 안 된다. 행이 없으면 **INSERT 한다** —
     조건검색 화면을 여는 것만으로 만져본 적 없는 자산군 계좌가 생기고,
     '손대지 않은 자산군'(summary 의 started=false)이 거짓이 된다.

숏(수량 음수)도 보유다. 숏이 빠지면 "내가 매도로 들고 있는 자리가 위험한가"를
물을 수 없다 — 정작 청산 판단이 급한 쪽이 그쪽이다.
"""
import pathlib
import sys

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.db.database import Base  # noqa: E402
from app.models.paper_account import PaperAccountState  # noqa: E402
from app.services import paper_trading_service as svc  # noqa: E402

USER_ID = 4242


@pytest.fixture
def session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _put(session, market: str, holdings: dict) -> None:
    """계좌 상태를 **저장 형식 그대로** 심는다 — 손으로 만든 형식이 아니다."""
    session.add(PaperAccountState(
        user_id=USER_ID, market=market,
        state={"cash": 1000.0, "seed_cash": 1000.0, "holdings": holdings},
    ))
    session.commit()


def _codes(out: dict) -> list:
    return [s["code"] for s in out["symbols"]]


class TestHoldingsBecomeScanTargets:
    def test_stock_and_coin_holdings_are_scannable(self, session):
        _put(session, "kr_stock", {
            "005930": {"code": "005930", "qty": 10, "avg_price": 70000.0},
        })
        _put(session, "crypto", {
            "KRW-BTC": {"code": "KRW-BTC", "qty": 0.01, "avg_price": 90000000.0},
        })
        _put(session, "us_stock", {
            "AAPL": {"code": "AAPL", "qty": 3, "avg_price": 200.0},
        })

        out = svc.get_holdings_symbols(session, USER_ID)

        assert set(_codes(out)) == {"005930", "KRW-BTC", "AAPL"}
        assert out["scannable"] == 3
        assert out["unsupported"] == []

    def test_short_position_is_a_holding(self, session):
        """수량이 음수인 숏도 들고 있는 자리다 — 여기서 빠지면 청산 판단을 못 한다."""
        _put(session, "kr_stock", {
            "005930": {"code": "005930", "qty": -5, "avg_price": 70000.0},
        })

        out = svc.get_holdings_symbols(session, USER_ID)

        assert _codes(out) == ["005930"]
        assert out["symbols"][0]["short"] is True, (
            "매도 포지션임을 알려주지 않으면 고객이 청산 방향을 반대로 잡는다"
        )

    def test_zero_qty_is_not_a_holding(self, session):
        """전량 매도한 자리는 보유가 아니다 — 스캔 대상에 남으면 안 된다."""
        _put(session, "kr_stock", {
            "005930": {"code": "005930", "qty": 0, "avg_price": 70000.0},
        })

        out = svc.get_holdings_symbols(session, USER_ID)

        assert out["symbols"] == []
        assert out["total"] == 0

    def test_symbols_feed_the_scan_endpoint_shape(self, session):
        """돌려준 항목이 `/api/condition/scan` 의 symbols 로 **그대로** 들어가야 한다."""
        from app.api.routes.condition_search import ScanSymbolIn

        _put(session, "kr_stock", {
            "005930": {"code": "005930", "qty": 10, "avg_price": 70000.0},
        })
        out = svc.get_holdings_symbols(session, USER_ID)

        picked = [ScanSymbolIn(**{k: v for k, v in s.items() if k in ("code", "name")})
                  for s in out["symbols"]]
        assert [p.code for p in picked] == ["005930"]


class TestHonestAboutWhatCannotBeScanned:
    def test_global_spot_and_futures_are_reported_not_dropped(self, session):
        """§178: 훑을 수 없는 자산군을 조용히 빼면 고객은 '안 걸린 것'으로 읽는다."""
        _put(session, "spot", {
            "BTC/USDT": {"code": "BTC/USDT", "qty": 0.5, "avg_price": 60000.0},
        })
        _put(session, "futures", {
            "ETH/USDT": {"code": "ETH/USDT", "qty": -1.0, "avg_price": 3000.0,
                         "leverage": 3.0, "margin": 1000.0},
        })

        out = svc.get_holdings_symbols(session, USER_ID)

        assert out["symbols"] == [], "일봉 소스가 없는 종목을 스캔 대상에 넣으면 안 된다"
        assert {u["code"] for u in out["unsupported"]} == {"BTC/USDT", "ETH/USDT"}
        assert out["total"] == 2, "빠뜨린 것 없이 보유 전부가 집계돼야 한다"
        for u in out["unsupported"]:
            assert u["reason"], "사유 없이 제외하면 고객은 이유를 알 수 없다"
            assert u["label"], "어느 자산군인지 알려줘야 화면이 설명할 수 있다"

    def test_scannable_and_unsupported_can_coexist(self, session):
        _put(session, "kr_stock", {
            "005930": {"code": "005930", "qty": 10, "avg_price": 70000.0},
        })
        _put(session, "futures", {
            "ETH/USDT": {"code": "ETH/USDT", "qty": -1.0, "avg_price": 3000.0},
        })

        out = svc.get_holdings_symbols(session, USER_ID)

        assert _codes(out) == ["005930"]
        assert out["scannable"] == 1
        assert len(out["unsupported"]) == 1


class TestReadOnly:
    def test_does_not_create_accounts(self, session):
        """★조회만으로 계좌가 생기면 안 된다★ 만져본 적 없는 자산군이 '시작함'이 된다."""
        before = session.query(PaperAccountState).count()
        assert before == 0

        out = svc.get_holdings_symbols(session, USER_ID)

        assert out["symbols"] == [] and out["unsupported"] == []
        assert session.query(PaperAccountState).count() == 0, (
            "행이 생겼다 — load_account/_row 를 쓰면 안 된다"
        )

    def test_does_not_fill_pending_orders(self, session):
        """★체결 알림을 삼키면 안 된다★ get_portfolio 를 부르면 대기 주문이 체결되고
        `newly_filled` 가 이 응답에서 소모되어 모의투자 화면에 영영 안 뜬다."""
        import ast
        import inspect
        import textwrap

        fn = ast.parse(textwrap.dedent(inspect.getsource(svc.get_holdings_symbols))).body[0]
        # 문서주석은 이 함정을 **설명하는** 자리라 그대로 두고, 실행되는 코드만 본다.
        body = fn.body[1:] if (fn.body and isinstance(fn.body[0], ast.Expr)
                               and isinstance(fn.body[0].value, ast.Constant)) else fn.body
        mod = ast.Module(body=body, type_ignores=[])
        called = {n.attr for n in ast.walk(mod) if isinstance(n, ast.Attribute)}
        called |= {n.id for n in ast.walk(mod) if isinstance(n, ast.Name)}
        for banned in ("get_portfolio", "load_account", "check_liquidations", "_row"):
            assert banned not in called, f"{banned} 를 부르면 안 된다"

    def test_only_my_holdings(self, session):
        session.add(PaperAccountState(
            user_id=USER_ID + 1, market="kr_stock",
            state={"holdings": {"000660": {"code": "000660", "qty": 7,
                                           "avg_price": 100.0}}},
        ))
        session.commit()
        _put(session, "kr_stock", {
            "005930": {"code": "005930", "qty": 10, "avg_price": 70000.0},
        })

        out = svc.get_holdings_symbols(session, USER_ID)

        assert _codes(out) == ["005930"], "남의 보유가 새어 나오면 안 된다"
