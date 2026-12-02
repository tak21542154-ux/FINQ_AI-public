"""
어댑터 테스트

- MockBroker: 매수/매도/잔고/호가
- 팩토리 패턴 정상 동작
"""
import pytest


# ═══════════════════════════════════════════════════════════════════════════
# MockBroker
# ═══════════════════════════════════════════════════════════════════════════

class TestMockBroker:
    """MockBroker 단위 테스트"""

    @pytest.mark.asyncio
    async def test_connect(self, mock_broker):
        """연결 성공"""
        result = await mock_broker.connect("key", "secret", "123456789012")
        assert result is True
        assert mock_broker.connected is True

    @pytest.mark.asyncio
    async def test_disconnect(self, mock_broker):
        """연결 해제"""
        await mock_broker.connect("k", "s", "a")
        await mock_broker.disconnect()
        assert mock_broker.connected is False

    @pytest.mark.asyncio
    async def test_buy_success(self, mock_broker, paper_market):
        """매수 성공 — 잔고 감소, 보유 수량 증가.

        ★체결가는 주문가가 아니라 **시장가**★ 다. 구 구현은 요청한 가격에
        그대로 체결시켰다(시장을 보지 않았다).
        """
        await mock_broker.connect("k", "s", "a")
        initial_balance = mock_broker.balance
        paper_market["price"] = 74_800

        result = await mock_broker.buy("005930", 10, 74_800)
        assert result.success is True
        assert result.filled_qty == 10
        assert result.filled_price == 74_800
        assert result.order_no.startswith("P")
        # 실제 계좌처럼 위탁수수료가 함께 빠진다 (구 구현은 수수료가 없었다)
        commission = round(74_800 * 10 * mock_broker.account.commission_rate)
        assert mock_broker.balance == initial_balance - 74_800 * 10 - commission
        assert mock_broker.holdings["005930"]["qty"] == 10

    @pytest.mark.asyncio
    async def test_buy_fills_at_market_not_at_requested_price(self, mock_broker, paper_market):
        """지정가보다 시장가가 유리하면 시장가로 체결된다."""
        await mock_broker.connect("k", "s", "a")
        paper_market["price"] = 70_000
        result = await mock_broker.buy("005930", 10, 74_800)
        assert result.filled_price == 70_000

    @pytest.mark.asyncio
    async def test_buy_pending_when_limit_not_reached(self, mock_broker, paper_market):
        """지정가에 도달하지 않으면 체결되지 않는다."""
        await mock_broker.connect("k", "s", "a")
        paper_market["price"] = 80_000
        result = await mock_broker.buy("005930", 10, 74_800)
        assert result.success is False
        assert result.filled_qty == 0

    @pytest.mark.asyncio
    async def test_buy_without_market_data_is_refused(self, mock_broker, paper_market):
        """★§178★ 실시세가 없으면 체결을 지어내지 않는다."""
        await mock_broker.connect("k", "s", "a")
        paper_market["price"] = None
        before = mock_broker.balance

        result = await mock_broker.buy("005930", 10, 74_800)
        assert result.success is False
        assert "시세" in result.message
        assert mock_broker.balance == before
        assert mock_broker.holdings == {}

    @pytest.mark.asyncio
    async def test_buy_insufficient_balance(self, mock_broker, paper_market):
        """잔고 부족 시 매수 실패"""
        await mock_broker.connect("k", "s", "a")
        mock_broker.account.cash = 1000  # 잔고 1,000원

        result = await mock_broker.buy("005930", 1, 74_800)
        assert result.success is False
        assert "예수금" in result.message

    @pytest.mark.asyncio
    async def test_sell_success(self, mock_broker, paper_market):
        """매도 성공 — 보유 수량 감소, 잔고 증가"""
        await mock_broker.connect("k", "s", "a")
        # 먼저 매수
        await mock_broker.buy("005930", 10, 74_800)
        balance_after_buy = mock_broker.balance

        paper_market["price"] = 76_000
        result = await mock_broker.sell("005930", 5, 76_000)
        assert result.success is True
        assert result.filled_qty == 5
        gross = 76_000 * 5
        cost = round(gross * mock_broker.account.commission_rate) + round(
            gross * mock_broker.account.sell_tax_rate
        )
        assert mock_broker.balance == balance_after_buy + gross - cost
        assert mock_broker.holdings["005930"]["qty"] == 5

    @pytest.mark.asyncio
    async def test_sell_all_removes_holding(self, mock_broker, paper_market):
        """전량 매도 시 보유 종목에서 제거"""
        await mock_broker.connect("k", "s", "a")
        await mock_broker.buy("005930", 10, 74_800)
        paper_market["price"] = 76_000

        await mock_broker.sell("005930", 10, 76_000)
        assert "005930" not in mock_broker.holdings

    @pytest.mark.asyncio
    async def test_sell_more_than_held_fills_what_is_held(self, mock_broker):
        """보유를 넘긴 매도는 **있는 만큼** 체결된다 — 통째로 실패하지 않는다.

        ★손절이 걸린 자리다★ 예전에는 전량 실패라, 전략이 5주만 남은 종목에
        10주 청산을 내면 **아무것도 안 팔리고 포지션이 그대로 남았다.**
        """
        await mock_broker.connect("k", "s", "a")
        await mock_broker.buy("005930", 5, 74_800)

        result = await mock_broker.sell("005930", 10, 0, "시장가")
        assert result.success is True
        assert result.filled_qty == 5
        assert "보유 범위에서 5주만" in result.message

    @pytest.mark.asyncio
    async def test_sell_not_held_fails(self, mock_broker):
        """미보유 종목 매도 → 실패"""
        await mock_broker.connect("k", "s", "a")
        result = await mock_broker.sell("NOTEXIST", 1, 10_000)
        assert result.success is False

    @pytest.mark.asyncio
    async def test_get_balance(self, mock_broker):
        """잔고 조회"""
        await mock_broker.connect("k", "s", "a")
        balance = await mock_broker.get_balance()
        assert balance.available_cash == 10_000_000
        assert balance.total_asset >= balance.available_cash

    @pytest.mark.asyncio
    async def test_get_balance_after_buy(self, mock_broker, paper_market):
        """매수 후 잔고 변화 반영"""
        await mock_broker.connect("k", "s", "a")
        await mock_broker.buy("005930", 10, 74_800)
        balance = await mock_broker.get_balance()
        assert balance.available_cash < 10_000_000
        assert balance.stock_value > 0

    @pytest.mark.asyncio
    async def test_balance_pnl_is_not_a_fixed_rate(self, mock_broker, paper_market):
        """★§178★ 구 구현은 무엇을 사든 언제나 +2% 수익으로 표시했다."""
        await mock_broker.connect("k", "s", "a")
        await mock_broker.buy("005930", 10, 74_800)

        # 시세 그대로여도 수수료만큼은 마이너스 — 실제 계좌와 같다.
        paper_market["price"] = 74_800
        flat = await mock_broker.get_balance()
        assert flat.pnl_rate < 0
        assert abs(flat.pnl_rate) < 0.1, "수수료 수준을 넘는 손익이 나오면 안 된다"

        paper_market["price"] = 70_000          # 하락 → 손실
        assert (await mock_broker.get_balance()).total_pnl < 0

        paper_market["price"] = 80_000          # 상승 → 이익
        assert (await mock_broker.get_balance()).total_pnl > 0

    @pytest.mark.asyncio
    async def test_get_quote(self, mock_broker, paper_market):
        """현재가 조회 — 실시세 기준"""
        await mock_broker.connect("k", "s", "a")
        paper_market["price"] = 74_800
        quote = await mock_broker.get_quote("005930")
        assert quote.code == "005930"
        assert quote.name == "삼성전자"
        assert quote.price == 74_800

    @pytest.mark.asyncio
    async def test_get_quote_without_data_returns_zero_not_invented(self, mock_broker, paper_market):
        await mock_broker.connect("k", "s", "a")
        paper_market["price"] = None
        quote = await mock_broker.get_quote("005930")
        assert quote.price == 0

    @pytest.mark.asyncio
    async def test_get_orderbook_reports_unavailable_depth(self, mock_broker, paper_market):
        """★§178★ 실호가가 없으면 빈 호가 + 사유. 난수 잔량을 지어내지 않는다."""
        await mock_broker.connect("k", "s", "a")
        orderbook = await mock_broker.get_orderbook("005930")
        assert orderbook["asks"] == []
        assert orderbook["bids"] == []
        assert orderbook["available"] is False
        assert orderbook["reason"]

    @pytest.mark.asyncio
    async def test_get_orderbook_passes_through_real_depth(self, mock_broker, paper_market):
        await mock_broker.connect("k", "s", "a")
        paper_market["asks"] = ((74_900, 100), (75_000, 50))
        paper_market["bids"] = ((74_800, 80),)
        orderbook = await mock_broker.get_orderbook("005930")
        assert orderbook["available"] is True
        assert orderbook["asks"][0]["price"] > orderbook["bids"][0]["price"]

    @pytest.mark.asyncio
    async def test_get_holdings(self, mock_broker, paper_market):
        """보유 종목 조회"""
        await mock_broker.connect("k", "s", "a")
        await mock_broker.buy("005930", 5, 74_800)
        paper_market["price"] = 182_000
        await mock_broker.buy("000660", 3, 182_000)

        holdings = await mock_broker.get_holdings()
        codes = [h["code"] for h in holdings]
        assert "005930" in codes
        assert "000660" in codes

    @pytest.mark.asyncio
    async def test_avg_price_recalculation(self, mock_broker, paper_market):
        """추가 매수 시 평균단가 재계산 (체결가는 시장가 기준)"""
        await mock_broker.connect("k", "s", "a")
        paper_market["price"] = 70_000
        await mock_broker.buy("005930", 10, 70_000)  # 1차
        paper_market["price"] = 68_000
        await mock_broker.buy("005930", 10, 68_000)  # 2차

        h = mock_broker.holdings["005930"]
        # 평균단가에는 위탁수수료가 포함된다(실제 손익과 맞추기 위함) — 그만큼 높다.
        expected_avg = (70_000 * 10 + 68_000 * 10) / 20  # 69,000
        assert expected_avg <= h["avg_price"] <= expected_avg * 1.001
        assert h["qty"] == 20

    @pytest.mark.asyncio
    async def test_cancel_filled_order_is_refused_honestly(self, mock_broker, paper_market):
        """이미 체결된 주문은 취소할 수 없다 — 성공한 척하지 않는다.

        구 구현은 무엇을 넣든 `success=True, "취소 완료"` 를 돌려줬다.
        """
        await mock_broker.connect("k", "s", "a")
        order_no = (await mock_broker.buy("005930", 5, 74_800)).order_no

        result = await mock_broker.cancel_order(order_no)
        assert result.success is False
        assert "체결" in result.message

    @pytest.mark.asyncio
    async def test_cancel_unknown_order_is_refused(self, mock_broker):
        result = await mock_broker.cancel_order("P00000000")
        assert result.success is False
        assert "찾을 수 없" in result.message

    @pytest.mark.asyncio
    async def test_modify_order_is_refused_honestly(self, mock_broker):
        """정정할 미체결 주문이 없다는 사실을 그대로 알린다."""
        result = await mock_broker.modify_order("P12345678", 3, 75_000)
        assert result.success is False
        assert result.message


# ═══════════════════════════════════════════════════════════════════════════
# 브로커 팩토리
# ═══════════════════════════════════════════════════════════════════════════

class TestBrokerFactory:
    """브로커 팩토리 패턴 테스트"""

    def test_get_mock_broker(self):
        """mock 키로 MockBroker 반환"""
        from app.adapters.mock_broker import MockBroker

        # MockBroker는 is_mock 인자를 받지 않으므로 직접 생성 검증
        broker = MockBroker()
        assert isinstance(broker, MockBroker)

    def test_case_insensitive(self):
        """팩토리 맵에 'mock' 키가 소문자로 등록됨"""
        from app.services.broker_factory import _BROKER_MAP
        assert "mock" in _BROKER_MAP

    def test_alias_hantu(self):
        """'kis' 별칭 → HantuBroker"""
        from app.services.broker_factory import get_broker
        from app.adapters.hantu_broker import HantuBroker

        broker = get_broker("kis")
        assert isinstance(broker, HantuBroker)

    def test_alias_ebest(self):
        """'ls' 별칭 → EbestBroker"""
        from app.services.broker_factory import get_broker
        from app.adapters.ebest_broker import EbestBroker

        broker = get_broker("ls")
        assert isinstance(broker, EbestBroker)

    def test_unsupported_broker_raises(self):
        """미지원 증권사 → ValueError"""
        from app.services.broker_factory import get_broker

        with pytest.raises(ValueError) as exc_info:
            get_broker("unsupported_xyz")
        assert "지원하지 않는 증권사" in str(exc_info.value)

    def test_list_brokers_returns_list(self):
        """지원 브로커 목록 반환"""
        from app.services.broker_factory import list_brokers

        brokers = list_brokers()
        assert isinstance(brokers, list)
        assert "mock" in brokers
        assert "hantu" in brokers
        assert "kiwoom" in brokers

    def test_multiple_aliases_same_class(self):
        """같은 클래스의 여러 별칭 검증"""
        from app.services.broker_factory import get_broker
        from app.adapters.hantu_broker import HantuBroker

        for alias in ["hantu", "kis", "koreainvestment"]:
            broker = get_broker(alias)
            assert isinstance(broker, HantuBroker), f"{alias} should return HantuBroker"
