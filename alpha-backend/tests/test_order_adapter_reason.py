"""인스턴스 주문이 «어댑터를 못 만들어» 끝난 회의 사유 문장.

★무엇을 못질하나★
  ⑴ 자격증명과 무관한 세 갈래에서 「API 키/Secret 확인 필요」 라고 하지 않는다.
  ⑵ 판정의 출처는 `UnifiedRegistry` 의 집합 **그대로**다 — 표를 두 벌로 베끼지 않았다.
  ⑶ 모르는 회는 종전 문장 **글자 그대로**다(사유를 지어내지 않는다).
"""

import pytest

from app.adapters.unified_registry import UnifiedRegistry
from app.services.order_adapter_reason import (
    BROKER_DISPLAY_NAMES,
    adapter_unavailable_reason,
)

_KEY_PHRASE = "API 키/Secret 확인 필요"


class TestStockNoEndpoint:
    """국내주식 — 두 방식 모두 벽인 증권사(삼성·미래에셋·대신·NH)."""

    @pytest.mark.parametrize("bt", sorted(UnifiedRegistry.STOCK_NO_ENDPOINT))
    def test_every_broker_in_the_table_gets_its_own_reason(self, bt):
        r = adapter_unavailable_reason(bt, "stock", is_mock=False)
        assert r.code == "stock_no_endpoint"
        assert r.credentials_may_help is False
        assert _KEY_PHRASE not in r.message

    @pytest.mark.parametrize("bt", sorted(UnifiedRegistry.STOCK_NO_ENDPOINT))
    def test_the_table_is_named_in_customer_words(self, bt):
        """집합이 늘면 이름을 같이 적게 만든다 — id 가 그대로 고객에게 뜨지 않게."""
        assert bt in BROKER_DISPLAY_NAMES
        r = adapter_unavailable_reason(bt, "stock", is_mock=False)
        assert BROKER_DISPLAY_NAMES[bt] in r.message

    def test_it_says_both_ways_are_walls(self):
        r = adapter_unavailable_reason("samsung", "stock", is_mock=False)
        assert "앱키(OpenAPI)" in r.message and "HTS 로그인(OCX)" in r.message

    def test_a_mock_account_is_told_it_is_the_same(self):
        """모의라도 실제로 도는 것은 키움 브릿지 한 벌이라 그 증권사로는 안 나간다."""
        r = adapter_unavailable_reason("nh", "stock", is_mock=True)
        assert r.code == "stock_no_endpoint"
        assert "모의투자 계좌도 같습니다" in r.message

    def test_a_live_account_does_not_get_the_mock_sentence(self):
        r = adapter_unavailable_reason("nh", "stock", is_mock=False)
        assert "모의투자" not in r.message

    @pytest.mark.parametrize("bt", ["kiwoom", "hantu", "kis", "ebest", "db", "toss"])
    def test_a_broker_outside_the_table_keeps_the_old_sentence(self, bt):
        """어댑터가 있는 증권사가 None 으로 끝났으면 사유를 모른다 — 지어내지 않는다."""
        r = adapter_unavailable_reason(bt, "stock", is_mock=False)
        assert r.code == "unknown"
        assert r.message == f"{bt} 어댑터 생성 실패 — {_KEY_PHRASE} (is_mock=False)"
        assert r.credentials_may_help is True


class TestUsStockNoAdapter:
    """해외주식 — 어댑터 파일이 0건인 증권사."""

    @pytest.mark.parametrize("bt", sorted(UnifiedRegistry.US_STOCK_NO_ADAPTER))
    def test_every_broker_in_the_table_gets_its_own_reason(self, bt):
        r = adapter_unavailable_reason(bt, "us_stock", is_mock=False)
        assert r.code == "us_stock_no_adapter"
        assert r.credentials_may_help is False
        assert _KEY_PHRASE not in r.message
        assert bt in BROKER_DISPLAY_NAMES
        assert BROKER_DISPLAY_NAMES[bt] in r.message

    def test_an_unknown_us_id_is_not_dropped_into_alpaca_words(self):
        """표 밖의 id 도 같은 갈래다 — 레지스트리가 그렇게 센다."""
        r = adapter_unavailable_reason("etrade", "us_stock", is_mock=False)
        assert r.code == "us_stock_no_adapter"

    @pytest.mark.parametrize("bt", ["alpaca", "kis_us"])
    def test_a_supported_us_broker_keeps_the_old_sentence(self, bt):
        r = adapter_unavailable_reason(bt, "us_stock", is_mock=False)
        assert r.code == "unknown"
        assert _KEY_PHRASE in r.message

    def test_it_points_at_accounts_that_actually_work(self):
        r = adapter_unavailable_reason("ibkr", "us_stock", is_mock=False)
        assert "Alpaca" in r.message


class TestDerivatives:
    """국내 선물옵션 — KIS 계열만 라우팅된다."""

    @pytest.mark.parametrize("ac", sorted(UnifiedRegistry.DERIVATIVES_ASSET_CLASSES))
    def test_a_non_kis_broker_is_told_the_truth(self, ac):
        r = adapter_unavailable_reason("kiwoom", ac, is_mock=False)
        assert r.code == "derivatives_unsupported"
        assert _KEY_PHRASE not in r.message
        assert "한국투자증권(KIS)" in r.message

    @pytest.mark.parametrize("bt", sorted(UnifiedRegistry.DERIVATIVES_BROKERS))
    def test_a_kis_broker_keeps_the_old_sentence(self, bt):
        r = adapter_unavailable_reason(bt, "kr_futures", is_mock=False)
        assert r.code == "unknown"
        assert _KEY_PHRASE in r.message


class TestOtherAssetClasses:
    """코인·현물·선물은 어댑터를 즉시 만든다 — None 이면 사유를 모른다."""

    @pytest.mark.parametrize("ac", ["crypto", "spot", "futures"])
    def test_they_keep_the_old_sentence(self, ac):
        r = adapter_unavailable_reason("upbit", ac, is_mock=False)
        assert r.code == "unknown"
        assert _KEY_PHRASE in r.message

    def test_a_missing_asset_class_is_read_as_stock(self):
        """라우트의 기본값(`asset_class or 'stock'`)과 같은 규칙이어야 한다."""
        assert adapter_unavailable_reason("samsung", None, is_mock=False).code == (
            "stock_no_endpoint"
        )


class TestNoSecondCopyOfTheTable:
    """표를 여기에 베껴 적지 않았다 — 레지스트리가 바뀌면 판정도 같이 바뀐다."""

    def test_it_reads_the_registry_set(self, monkeypatch):
        monkeypatch.setattr(
            UnifiedRegistry, "STOCK_NO_ENDPOINT", set(), raising=True
        )
        r = adapter_unavailable_reason("samsung", "stock", is_mock=False)
        assert r.code == "unknown", "표에서 빠졌는데도 «미연동» 이라고 말한다"

    def test_a_new_member_is_covered_at_once(self, monkeypatch):
        monkeypatch.setattr(
            UnifiedRegistry,
            "US_STOCK_NO_ADAPTER",
            UnifiedRegistry.US_STOCK_NO_ADAPTER | {"alpaca"},
            raising=True,
        )
        r = adapter_unavailable_reason("alpaca", "us_stock", is_mock=False)
        assert r.code == "us_stock_no_adapter"


class TestNoInvestmentAdvice:
    """컴플라이언스 — 사유 문장이 권유·보장으로 읽히지 않는다."""

    @pytest.mark.parametrize(
        "args",
        [
            ("samsung", "stock", False),
            ("samsung", "stock", True),
            ("ibkr", "us_stock", False),
            ("kiwoom", "kr_futures", False),
        ],
    )
    def test_forbidden_words_are_absent(self, args):
        msg = adapter_unavailable_reason(*args).message
        for bad in ("자동매매", "수익", "보장", "추천", "자문", "일임"):
            assert bad not in msg


class TestTheRouteActuallyUsesIt:
    """배선이 빠지면 조용히 종전 문장으로 되돌아간다 — 소스로 못질한다."""

    def test_place_order_raises_with_the_split_reason(self):
        import inspect

        from app.api.routes import instances as route_mod

        src = inspect.getsource(route_mod.place_order_on_instance)
        assert "adapter_unavailable_reason(" in src
        assert "raise HTTPException(500, reason.message)" in src

    def test_the_old_literal_is_gone_from_the_route(self):
        """라우트가 그 문장을 직접 적는 자리는 0곳이어야 한다(사유 모듈 한 벌만 쓴다)."""
        from pathlib import Path

        import app.api.routes.instances as route_mod

        src = Path(route_mod.__file__).read_text(encoding="utf-8")
        code = "\n".join(
            ln for ln in src.splitlines() if not ln.lstrip().startswith("#")
        )
        assert _KEY_PHRASE not in code
