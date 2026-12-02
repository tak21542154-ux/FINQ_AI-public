"""어드민 감시가 «가동인데 주문이 못 나가는 계좌» 를 갈라 세는지 못박는다.

BACKLOG ⓖ-7 — PC(`0e188f918`)·폰(`6492c80c0`)이 이미 갈라 말하는 그 어긋남을
운영자 화면만 못 보고 있었다.
"""
import pytest

from app.services.instance_admin_view import adapter_missing, annotate_instance_rows


class TestAdapterMissing:
    @pytest.mark.parametrize("bt", ["yuanta", "kb", "nxt", "YUANTA", " kb "])
    def test_no_adapter_brokers(self, bt):
        assert adapter_missing(bt) is True

    @pytest.mark.parametrize(
        "bt", ["kiwoom", "hantu", "kis", "mock", "upbit", "binance", "alpaca", "coinbase"]
    )
    def test_supported_brokers(self, bt):
        assert adapter_missing(bt) is False

    def test_blank_broker_is_unknown_not_missing(self):
        """모르는 것을 «미연동» 이라 말하지 않는다(§178)."""
        assert adapter_missing("") is None
        assert adapter_missing(None) is None
        assert adapter_missing("   ") is None

    def test_derivatives_use_explicit_asset_class(self):
        # 국내 선물·옵션 어댑터는 있다 — 실주문이 막힌 것은 별개의 사실이다.
        assert adapter_missing("kis", "kr_futures") is False
        assert adapter_missing("hantu", "kr_options") is False
        # 파생 자산군인데 KIS 계열이 아니면 라우팅될 어댑터가 없다.
        assert adapter_missing("kiwoom", "kr_futures") is True

    @pytest.mark.parametrize("bt", ["ibkr", "schwab", "tdameritrade", "IBKR", " schwab "])
    def test_us_stock_without_adapter(self, bt):
        """표에 이름은 있는데 어댑터 파일이 0건인 셋 (2026-09-10 실측).

        `asset_class_for()` 는 이 셋에 "us_stock" 을 돌려주지만 `create_adapter()` 는
        None 으로 거절한다. 여기서 «어댑터 있다» 라고 답하면 그런 계좌가 가동 중이어도
        어드민이 한 건도 안 세어, 고객의 「매매가 안 됩니다」 문의에 원인이 안 보인다.
        """
        assert adapter_missing(bt) is True
        assert adapter_missing(bt, "us_stock") is True

    def test_us_stock_with_adapter_still_fine(self):
        """해외주식을 통째로 «미연동» 이라 말하지 않는다 — 붙는 둘은 그대로다."""
        for bt in ("alpaca", "kis_us"):
            assert adapter_missing(bt, "us_stock") is False

    def test_judgment_follows_the_registry_not_a_copy(self):
        """이름을 어드민에 하드코딩하지 않았는지 — 실행 경로의 그 집합을 읽는지 못박는다.

        어댑터가 생겨 `US_STOCK_NO_ADAPTER` 에서 빠지면 이 집계도 **저절로** 사라져야
        한다. 사본을 들고 있으면 그때부터 거짓말이 된다.
        """
        from app.adapters.unified_registry import UnifiedRegistry

        assert UnifiedRegistry.US_STOCK_NO_ADAPTER, "빈 집합이면 이 판정은 무의미하다"
        for bt in UnifiedRegistry.US_STOCK_NO_ADAPTER:
            assert adapter_missing(bt, "us_stock") is True
        live = UnifiedRegistry.US_STOCK_BROKERS - UnifiedRegistry.US_STOCK_NO_ADAPTER
        for bt in live:
            assert adapter_missing(bt, "us_stock") is False


class TestAnnotateRows:
    def _rows(self):
        return [
            {"id": 1, "broker_type": "kiwoom", "asset_class": "stock", "status": "running"},
            {"id": 2, "broker_type": "yuanta", "asset_class": "stock", "status": "running"},
            {"id": 3, "broker_type": "kb", "asset_class": "stock", "status": "stopped"},
            {"id": 4, "broker_type": "nxt", "asset_class": "crypto", "status": "running"},
            {"id": 5, "broker_type": "", "asset_class": "stock", "status": "running"},
        ]

    def test_counts_only_running_without_adapter(self):
        rows = self._rows()
        agg = annotate_instance_rows(rows)
        assert agg["running_blind_total"] == 2  # #2, #4
        assert agg["blind_by_asset_class"] == {"stock": 1, "crypto": 1}

    def test_stopped_instance_is_not_blind(self):
        rows = self._rows()
        annotate_instance_rows(rows)
        assert rows[2]["broker_adapter_missing"] is True
        assert rows[2]["trading_blind"] is False  # 멈춘 계좌는 «가동» 이 아니다

    def test_unknown_broker_counted_separately(self):
        rows = self._rows()
        agg = annotate_instance_rows(rows)
        assert agg["running_broker_unknown_total"] == 1  # #5
        assert rows[4]["broker_adapter_missing"] is None
        assert rows[4]["trading_blind"] is False

    def test_existing_fields_untouched(self):
        rows = self._rows()
        annotate_instance_rows(rows)
        assert rows[0]["status"] == "running"
        assert rows[0]["broker_type"] == "kiwoom"
        assert rows[0]["trading_blind"] is False

    def test_empty_list(self):
        agg = annotate_instance_rows([])
        assert agg == {
            "running_blind_total": 0,
            "running_broker_unknown_total": 0,
            "blind_by_asset_class": {},
        }
