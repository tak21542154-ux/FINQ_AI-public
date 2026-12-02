"""코인 어댑터 모의 모드 — 시세는 실데이터, 포지션은 지어내지 않는다 (§178).

★고친 문제★
    API 키가 없으면(=모의 모드) 두 어댑터가 시장을 통째로 지어냈다.

    app/adapters/ccxt_adapter.py (선물)
        MOCK_TICKER    = {"BTC/USDT:USDT": {"last": 65432.10, "fundingRate": 0.0001}, ...}
        MOCK_POSITIONS = [{"symbol": "BTC/USDT:USDT", "side": "long", "contracts": 0.01,
                           "unrealizedPnl": 14.32, "percentage": 2.24}]
        asks = price ± i*5   (기계적 호가 생성)

    app/adapters/spot_ccxt_adapter.py (현물)
        MOCK_TICKER = {"BTC/USDT": {"last": 67_500.0}, "ETH/USDT": ..., "SOL/USDT": ...}
        asks = price ± i*0.5

    ① 갱신되지 않는 숫자가 고객 화면에 **비트코인 실시세**로 보였고
    ② **사용자가 연 적도 없는 BTC 롱 포지션이 +$14.32 수익 중**으로 표시됐다.
       (구 MockBroker 의 "무엇을 사든 항상 +2%" 와 같은 계열)

★지금 계약★
    모의투자는 **주문이 밖으로 안 나가는 것**이지 **시장이 가짜인 것**이 아니다.
    거래소 공개 API 는 키 없이 시세·호가를 준다 → 모의 모드도 실시세를 쓴다.
    못 받으면 예외 또는 빈 호가 — 지어내지 않는다.
"""

import pytest


class TestFabricatedConstantsRemoved:
    def test_spot_has_no_mock_ticker(self):
        """★핵심★ 하드코딩 시세표가 되살아나면 안 된다."""
        import app.adapters.spot_ccxt_adapter as sp

        assert not hasattr(sp, "MOCK_TICKER"), "현물 하드코딩 시세표가 부활했다"

    def test_futures_has_no_mock_ticker(self):
        import app.adapters.ccxt_adapter as fu

        assert not hasattr(fu, "MOCK_TICKER"), "선물 하드코딩 시세표가 부활했다"

    def test_futures_mock_positions_is_empty(self):
        """★핵심★ 사용자가 연 적 없는 포지션이 수익 중으로 보이면 안 된다."""
        import app.adapters.ccxt_adapter as fu

        assert fu.MOCK_POSITIONS == [], (
            "모의 계좌에 초기 포지션이 박혀 있다 — 열지도 않은 포지션이 표시된다"
        )

    def test_seed_balance_is_still_allowed(self):
        """시드 자금 자체는 모의투자의 정상 요소다(매매하면 움직여야 할 뿐)."""
        import app.adapters.spot_ccxt_adapter as sp

        assert isinstance(sp.MOCK_BALANCE, dict)


class TestSourceHasNoMechanicalOrderbook:
    """호가를 산술식으로 만들어내는 코드가 되살아나지 않는지."""

    @pytest.mark.parametrize(
        "module_path",
        ["app/adapters/ccxt_adapter.py", "app/adapters/spot_ccxt_adapter.py"],
    )
    def test_no_generated_book(self, module_path):
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        src = (root / module_path).read_text(encoding="utf-8")
        for line in src.splitlines():
            s = line.strip()
            if s.startswith(("#", "*", "//")):
                continue      # 과거 사례를 적어둔 주석은 위반이 아니다
            assert "for i in range(1, limit + 1)" not in s, (
                f"{module_path}: 호가를 기계적으로 생성하는 코드가 있다"
            )


class TestPublicMarketHelper:
    """공개 시세 헬퍼 — 실패 시 None. 값을 지어내지 않는다."""

    def test_unknown_exchange_returns_none(self):
        import asyncio

        from app.adapters.public_market import public_ticker

        out = asyncio.run(public_ticker("존재하지않는거래소", "BTC/USDT"))
        assert out is None

    def test_orderbook_unknown_exchange_returns_none(self):
        import asyncio

        from app.adapters.public_market import public_orderbook

        assert asyncio.run(public_orderbook("존재하지않는거래소", "BTC/USDT")) is None

    def test_helper_never_returns_fabricated_shape(self):
        """헬퍼가 시세 값을 직접 만들지 않는지.

        ★주의★ 문자열 포함 검사를 소스 전체에 걸면 **과거 사례를 설명한 주석**에
        걸린다(실제로 이 테스트가 그렇게 실패했다). 코드 줄만 검사한다 —
        앞서 겪은 것과 같은 함정이다.
        """
        import ast
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        path = root / "app/adapters/public_market.py"
        tree = ast.parse(path.read_text(encoding="utf-8"))

        # 모듈/함수 최상위에 시세처럼 보이는 dict 상수를 두지 않는다.
        for node in ast.walk(tree):
            if isinstance(node, ast.Dict):
                keys = [k.value for k in node.keys if isinstance(k, ast.Constant)]
                assert "last" not in keys, "헬퍼가 시세 값을 직접 만들고 있다"


class TestMockModeUsesRealPrices:
    """모의 모드 시세 경로가 공개 API 를 부르는지 — 소스 수준 고정."""

    @pytest.mark.parametrize(
        "module_path",
        ["app/adapters/ccxt_adapter.py", "app/adapters/spot_ccxt_adapter.py"],
    )
    def test_calls_public_ticker(self, module_path):
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        src = (root / module_path).read_text(encoding="utf-8")
        assert "public_ticker(" in src, f"{module_path}: 모의 모드가 공개 시세를 안 쓴다"
        assert "public_orderbook(" in src, f"{module_path}: 모의 모드가 공개 호가를 안 쓴다"

    def test_funding_rate_not_invented(self):
        """펀딩비를 못 받으면 0.0001 같은 그럴듯한 값으로 메우지 않는다."""
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        src = (root / "app/adapters/ccxt_adapter.py").read_text(encoding="utf-8")
        i = src.index("async def get_funding_rate")
        window = src[i:i + 900]
        assert '"fundingRate": None' in window, "펀딩비 미조회 시 None 을 돌려줘야 한다"


class TestFuturesTickersEndpoint:
    """시세를 못 받았을 때 **빈 목록 + 사유** — 하드코딩 시세로 폴백하지 않는다.

    예전 라우트는 공개 조회 실패 시 어댑터의 mock 폴백으로 갱신되지 않는
    하드코딩 시세(BTC 65,432 등)를 돌려줬고, 화면에는 그것이 실시세로 보였다.
    같은 파일의 캔들 엔드포인트는 이미 `source='none'` 규약을 쓰고 있었다 —
    시세도 같은 규약을 따른다.
    """

    def test_route_does_not_fall_back_to_mock_constants(self):
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        src = (root / "app/api/routes/futures.py").read_text(encoding="utf-8")
        i = src.index('@router.get("/tickers")')
        window = src[i:i + 2200]
        assert '"source": "none"' in window, "실패 시 source='none' 규약을 따르지 않는다"
        assert '"tickers": {}' in window, "실패 시 빈 목록을 돌려주지 않는다"

    def test_failure_is_not_500(self):
        """500 은 화면이 사유를 보여주기 어렵다 — 200 + available:false 가 낫다."""
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        src = (root / "app/api/routes/futures.py").read_text(encoding="utf-8")
        i = src.index('@router.get("/tickers")')
        window = src[i:i + 2200]
        assert "status_code=500" not in window
