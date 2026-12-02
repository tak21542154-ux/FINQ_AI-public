"""예약매매 — 접수(ack)를 체결로 위장하지 않는다 + 코인 모의/실거래 분리 (§178).

★고친 문제 1 — 접수를 체결로 기록★
    `_execute_entry` 는 브로커 응답에 주문번호만 있으면(=접수) 전략 상태를
    'entered' 로 바꾸고, 브로커가 체결가를 안 주면 **현재가를 체결가로 가정**해
    `entry_fill_price` 에 넣었다. 청산은 그 가정 가격으로 `realized_pnl` 까지
    계산했다. `OrderExecution` 계층은 acked/filled 를 엄격히 구분하는데,
    ★고객이 화면에서 보는 것은 ScheduledStrategy 행★이다.
    게다가 `_poll_fill_confirm`(재폴링)과 `_mark_reconciled`(대사)는
    OrderExecution 만 갱신하고 전략 행엔 되쓰지 않아, 나중에 진짜 체결가가
    확인돼도 **가정값이 영구히 남았다.**

★고친 문제 2 — 코인 모의투자가 실거래소에 붙었다★
    `UnifiedRegistry` 와 `InstanceManager` 는 asset_class='crypto' 일 때
    **is_mock 을 보지 않고** 실거래소 어댑터를 만들고 API 키를 주입했다.
      · 모의 인스턴스에서 실주문이 나갈 수 있었다.
      · 코인 어댑터에 `is_mock` 속성이 없어 엔진의
        `getattr(broker, "is_mock", True)` 가 항상 True 로 읽혔고,
        ★실자금 코인 전략매매가 라이센스 게이트를 통째로 건너뛰었다.★

★고친 문제 3 — 지정가가 시장가로 처리★
    `PaperAccount.place_order` 는 `order_type == "지정가"` 정확일치로 판정하는데
    예약매매 엔진은 영문 'limit' 을 넘긴다 → 지정가 취급이 통째로 빠졌다.
"""

import pytest

from app.adapters.broker_base import OrderResult


# ──────────────────────────────────────────────────────────────────────────
# 1. 체결 확정 판정
# ──────────────────────────────────────────────────────────────────────────
class TestFillConfirmation:
    """`_fill_confirmation` — 수량과 가격이 둘 다 실제로 와야 '확정'이다."""

    def _fc(self, res, fallback=1000.0, broker=None):
        from app.engine.scheduled_strategy_engine import _fill_confirmation

        return _fill_confirmation(res, fallback, broker)

    def test_ccxt_ack_only_is_not_confirmed(self):
        """접수 응답(id만) — 체결 아님. 예전엔 이걸 체결로 기록했다."""
        price, confirmed, src = self._fc({"id": "abc-123"})
        assert confirmed is False
        assert src == "assumed_ack"
        assert price == 1000.0, "가격은 종전대로 fallback — 다만 확정이 아님을 알린다"

    def test_ccxt_unfilled_limit_price_is_not_evidence(self):
        """★핵심★ 미체결 지정가도 `price` 는 담겨 온다 — 근거로 쓰면 안 된다."""
        res = {"id": "x", "price": 74800, "filled": 0, "average": None}
        _, confirmed, src = self._fc(res)
        assert confirmed is False, "filled=0 인데 체결로 판정했다"
        assert src == "assumed_ack"

    def test_ccxt_filled_is_confirmed(self):
        price, confirmed, src = self._fc({"id": "x", "filled": 3, "average": 74850.0})
        assert confirmed is True
        assert price == 74850.0
        assert src == "broker"

    def test_order_result_ack_only(self):
        """OrderResult(success=True) 지만 체결수량 0 — 접수일 뿐이다."""
        _, confirmed, src = self._fc(OrderResult(success=True, order_no="1", filled_qty=0))
        assert confirmed is False
        assert src == "assumed_ack"

    def test_order_result_filled(self):
        price, confirmed, _ = self._fc(
            OrderResult(success=True, order_no="1", filled_qty=10, filled_price=5000.0)
        )
        assert confirmed is True
        assert price == 5000.0

    def test_paper_broker_source_is_paper(self):
        """모의 체결은 확정이지만 출처를 'paper' 로 구분한다."""

        class _Paper:
            is_mock = True

        _, confirmed, src = self._fc(
            OrderResult(success=True, filled_qty=1, filled_price=100.0), broker=_Paper()
        )
        assert confirmed is True
        assert src == "paper"

    @pytest.mark.parametrize("res", [None, {}, "garbage", 0])
    def test_junk_never_confirms(self, res):
        _, confirmed, _ = self._fc(res)
        assert confirmed is False

    # ── ★접수 응답이 ⟪우리가 보낸 가격⟫ 을 되돌려 준 회(2026-10-17)★ ──────────
    #   ccxt 쪽은 「`price` 는 미체결이어도 지정가가 그대로 담기므로 근거로 쓰면
    #   안 된다」 를 처음부터 지켰는데, `OrderResult` 쪽에는 그 짝이 없었다 —
    #   국내주식 어댑터 열이 ★체결 조회를 0회 하고★ 접수 성공에
    #   `filled_qty=qty, filled_price=price` 를 우리가 넘긴 인자로 지어 돌려준다.

    def test_echoed_request_price_is_not_evidence(self):
        """★핵심★ 체결가가 ⟪우리가 보낸 주문가⟫ 와 같은 값이면 근거가 아니다."""
        price, confirmed, src = self._fc(
            OrderResult(success=True, order_no="1", filled_qty=10, filled_price=1000.0),
            fallback=1000.0,
        )
        assert confirmed is False, "접수 응답의 에코를 ⟪증권사 확정⟫ 으로 읽었다"
        assert src == "assumed_ack"
        assert price == 1000.0, "가격은 종전과 같은 값 — 바뀌는 것은 ⟪확정인가⟫ 뿐이다"

    def test_independent_fill_price_still_confirms(self):
        """증권사가 ⟪다른 값⟫ 을 주면 그것은 진짜 체결가다 — 종전대로 확정."""
        price, confirmed, src = self._fc(
            OrderResult(success=True, order_no="1", filled_qty=10, filled_price=1005.0),
            fallback=1000.0,
        )
        assert (price, confirmed, src) == (1005.0, True, "broker")

    def test_mock_ledger_echo_still_confirms(self):
        """모의는 제외한다 — `PaperAccount` 가 「체결됐다」 면 그 가격에 체결된 것이다."""

        class _Paper:
            is_mock = True

        _, confirmed, src = self._fc(
            OrderResult(success=True, filled_qty=1, filled_price=1000.0),
            fallback=1000.0, broker=_Paper(),
        )
        assert (confirmed, src) == (True, "paper")

    def test_ccxt_average_equal_to_request_still_confirms(self):
        """ccxt `average` 는 ⟪평균체결가⟫ 라 주문가와 같아도 진짜 체결 근거다."""
        price, confirmed, src = self._fc(
            {"id": "x", "filled": 3, "average": 1000.0}, fallback=1000.0)
        assert (price, confirmed, src) == (1000.0, True, "broker")

    def test_money_number_does_not_move(self):
        """★돈 쪽 수는 0글자 움직인다★ 에코 회의 체결가 = 종전 `_fill_price` 값."""
        from app.engine.scheduled_strategy_engine import _fill_price

        res = OrderResult(success=True, filled_qty=10, filled_price=1000.0)
        assert self._fc(res, fallback=1000.0)[0] == _fill_price(res, 1000.0)

    def test_zero_or_unknown_request_price_does_not_gate(self):
        """주문가를 모르는 회(0·None)는 ⟪에코⟫ 를 셀 수 없다 — 종전 판정 그대로."""
        res = OrderResult(success=True, filled_qty=10, filled_price=1000.0)
        assert self._fc(res, fallback=0.0)[1] is True
        assert self._fc(res, fallback=None)[1] is True


# ──────────────────────────────────────────────────────────────────────────
# 2. 체결 확정의 전략 행 되쓰기
# ──────────────────────────────────────────────────────────────────────────
class TestSyncStrategyFill:
    """`_sync_strategy_fill` — 확정된 체결을 고객이 보는 행에도 반영한다."""

    def test_exit_boundary_prefix_is_matched(self):
        """★회귀 방지★ boundary 는 'exit_take_profit' 처럼 사유가 붙는다.

        정확일치('exit')로 비교하면 청산 확정이 영영 반영되지 않는다.
        `_warn_if_contradicts` 가 startswith 를 쓰는 것과 같은 이유다.
        """
        import inspect

        from app.engine.scheduled_strategy_engine import _sync_strategy_fill

        src = inspect.getsource(_sync_strategy_fill)
        assert 'boundary == "exit"' not in src, "정확일치로 비교하면 청산이 누락된다"
        assert 'boundary == "entry"' not in src
        assert "startswith" in src

    def test_price_unknown_does_not_confirm(self):
        """가격을 모르면(fill_price=0) confirmed 를 올리지 않는다.

        잔고 교차확인은 '체결됐다'는 사실만 알려주고 체결가는 모른다.
        모르는 가격을 확정으로 표기하는 것이야말로 지어내는 것이다.
        """
        import inspect

        from app.engine.scheduled_strategy_engine import _sync_strategy_fill

        src = inspect.getsource(_sync_strategy_fill)
        assert "price_known" in src, "가격 확정 여부를 구분하지 않는다"


class TestWriteBackWired:
    """되쓰기 호출이 실제로 연결돼 있는가 — 함수만 있고 안 부르면 의미가 없다."""

    @pytest.mark.parametrize(
        "func_name", ["_poll_fill_confirm", "_mark_reconciled"]
    )
    def test_confirmation_paths_call_sync(self, func_name):
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(getattr(eng, func_name))
        assert "_sync_strategy_fill" in src, (
            f"{func_name} 이 체결을 확정하고도 전략 행에 되쓰지 않는다 — "
            "고객 화면은 접수 시점의 가정 가격에 머문다"
        )

    def test_entry_records_confirmation_flag(self):
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._execute_entry)
        assert "entry_fill_confirmed" in src
        assert "_fill_confirmation" in src

    def test_model_has_confirmation_columns(self):
        from app.models.models import ScheduledStrategy

        cols = ScheduledStrategy.__table__.columns
        for c in ("entry_fill_confirmed", "exit_fill_confirmed",
                  "entry_fill_source", "exit_fill_source"):
            assert c in cols, f"{c} 컬럼 누락"

    def test_runtime_migration_registered(self):
        """기존 운영 DB 에도 컬럼이 추가돼야 한다 — 없으면 기동 시 터진다."""
        from app.db.runtime_migrations import PENDING_COLUMNS

        names = {(t, c) for t, c, _ in PENDING_COLUMNS}
        for c in ("entry_fill_confirmed", "exit_fill_confirmed",
                  "entry_fill_source", "exit_fill_source"):
            assert ("scheduled_strategies", c) in names, f"{c} 마이그레이션 누락"


# ──────────────────────────────────────────────────────────────────────────
# 3. 주문유형 표기 통일
# ──────────────────────────────────────────────────────────────────────────
class TestOrderTypeNormalization:
    @pytest.mark.parametrize("raw", ["limit", "LIMIT", "지정가", " Limit "])
    def test_limit_variants(self, raw):
        from app.engine.paper_account import _normalize_order_type

        assert _normalize_order_type(raw) == "지정가"

    @pytest.mark.parametrize("raw", ["market", "MARKET", "시장가"])
    def test_market_variants(self, raw):
        from app.engine.paper_account import _normalize_order_type

        assert _normalize_order_type(raw) == "시장가"

    def test_unknown_is_untouched(self):
        """모르는 값을 임의로 해석하지 않는다."""
        from app.engine.paper_account import _normalize_order_type

        assert _normalize_order_type("조건부지정가") == "조건부지정가"

    def test_english_limit_reaches_resting_logic(self):
        """엔진이 넘기는 'limit' 이 지정가 판정을 통과하는가."""
        import inspect

        from app.engine.paper_account import PaperAccount

        src = inspect.getsource(PaperAccount.place_order)
        assert "_normalize_order_type" in src, (
            "정규화 없이 '지정가' 정확일치로 판정하면 엔진의 'limit' 주문이 "
            "시장가처럼 처리된다"
        )


# ──────────────────────────────────────────────────────────────────────────
# 4. 코인 모의투자 브로커
# ──────────────────────────────────────────────────────────────────────────
class TestPaperCryptoBroker:
    def _broker(self):
        from app.adapters.mock_broker import PaperCryptoBroker

        return PaperCryptoBroker()

    def test_is_mock_true(self):
        assert self._broker().is_mock is True

    def test_applies_crypto_rules(self):
        """코인 규칙 — 수수료 0.05%, 세금 0, 소수 수량, 최소 5,000원."""
        acc = self._broker().account
        assert acc.commission_rate == pytest.approx(0.0005)
        assert acc.sell_tax_rate == 0.0, "코인에는 증권거래세가 없다"
        assert acc.integer_qty is False, "0.001 BTC 를 못 사면 코인이 아니다"
        assert acc.min_order_amount == pytest.approx(5_000.0)

    def test_has_crypto_order_interface(self):
        """예약매매 엔진이 코인에 대해 호출하는 이름들이 다 있는가."""
        b = self._broker()
        for m in ("buy_market", "buy_limit", "sell_market", "sell_limit"):
            assert hasattr(b, m), f"{m} 없음 — 엔진이 AttributeError 를 낸다"

    def test_load_state_reapplies_crypto_rules(self):
        """★회귀 방지★ 복원 후 규칙이 주식 기본값으로 돌아가면 안 된다.

        `PaperAccount.from_dict` 는 요율·호가규칙을 복원하지 않는다(일부러).
        여기서 다시 입히지 않으면 복원된 코인 계좌가 주식 수수료·정수 수량이 된다.
        """
        b = self._broker()
        state = b.dump_state()
        b.load_state(state)
        assert b.account.integer_qty is False
        assert b.account.commission_rate == pytest.approx(0.0005)
        assert b.account.min_order_amount == pytest.approx(5_000.0)

    def test_uses_crypto_market_data(self):
        """시세 출처가 업비트 실데이터인가 — 주식 조달기를 쓰면 안 된다."""
        import inspect

        from app.adapters.mock_broker import PaperCryptoBroker

        src = inspect.getsource(PaperCryptoBroker._snapshot_for)
        assert "paper_market_crypto" in src
        assert "get_crypto_snapshot" in src


# ──────────────────────────────────────────────────────────────────────────
# 5. 모의/실거래 분리
# ──────────────────────────────────────────────────────────────────────────
class TestCryptoMockLiveSeparation:
    def test_mock_returns_paper_broker(self):
        """is_mock=True 면 실거래소 어댑터가 나오면 안 된다."""
        from app.adapters.mock_broker import PaperCryptoBroker
        from app.adapters.unified_registry import UnifiedRegistry

        a = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="upbit", is_mock=True,
            api_key="REAL_KEY", api_secret="REAL_SECRET", asset_class="crypto",
        )
        assert isinstance(a, PaperCryptoBroker), (
            "모의인데 실거래소 어댑터가 반환됐다 — 실주문이 나갈 수 있다"
        )

    def test_mock_never_receives_real_keys(self):
        """★핵심★ 모의 어댑터에 실제 키가 심어지면 안 된다."""
        from app.adapters.unified_registry import UnifiedRegistry

        a = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="upbit", is_mock=True,
            api_key="REAL_KEY", api_secret="REAL_SECRET", asset_class="crypto",
        )
        for attr in ("_access_key", "_secret_key", "_access_token"):
            assert getattr(a, attr, None) != "REAL_KEY"
            assert getattr(a, attr, None) != "REAL_SECRET"

    def test_live_adapter_is_marked_not_mock(self):
        """★핵심★ 실거래 코인 어댑터에 is_mock=False 가 심겨야 한다.

        없으면 `getattr(broker, "is_mock", True)` 가 True 로 읽혀
        라이센스 게이트가 통째로 건너뛰어진다(만료 고객도 주문이 나간다).
        """
        from app.adapters.unified_registry import UnifiedRegistry

        a = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="upbit", is_mock=False,
            api_key="k", api_secret="s", asset_class="crypto",
        )
        assert a is not None
        assert getattr(a, "is_mock", None) is False, (
            "실거래 코인 어댑터에 is_mock 표기가 없다 — 라이센스 검사가 건너뛰어진다"
        )

    def test_license_gate_reads_is_mock(self):
        """게이트가 is_mock 을 근거로 삼는다는 전제를 고정한다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._license_blocks_buy)
        assert 'getattr(broker, "is_mock", True)' in src
        assert "is_license_valid" in src


class TestLicenseGateOnAllBuyPaths:
    """★실자금 매수 경로는 3개다★ — 하나만 막으면 나머지로 새어 나간다.

    라이센스 검사는 `_execute_entry` 안에만 인라인으로 있었다. 그래서 라이센스가
    만료돼도 **이미 진입한 전략의 추가 매수(물타기·분할)는 계속 나갔다.**
    물타기는 차수마다 금액이 배수로 커져 피해가 오히려 더 크다.
    """

    @pytest.mark.parametrize(
        "func_name", ["_execute_entry", "_execute_dca_add", "_split_buy_tranche"]
    )
    def test_every_buy_path_checks_license(self, func_name):
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(getattr(eng, func_name))
        assert "_license_blocks_buy" in src, (
            f"{func_name} 이 라이센스 검사 없이 매수한다 — 만료 고객 주문이 나간다"
        )

    def test_exit_paths_are_not_blocked(self):
        """청산·매도는 막지 않는다 — 만료 후에도 포지션 정리는 허용해야 안전하다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        for name in ("_execute_exit", "_execute_half_sell", "_split_sell_tranche"):
            src = inspect.getsource(getattr(eng, name))
            assert "_license_blocks_buy" not in src, (
                f"{name} 에 매수용 라이센스 차단이 걸렸다 — 만료 고객이 "
                "보유 포지션을 정리하지 못하게 된다(더 위험하다)"
            )

    def test_mock_is_never_blocked(self):
        """모의투자는 라이센스와 무관하다 — 연습을 막을 이유가 없다."""

        class _Mock:
            is_mock = True

        from app.engine.scheduled_strategy_engine import _license_blocks_buy

        class _S:
            user_id = 1
            id = 1

        assert _license_blocks_buy(_S(), _Mock(), "005930", "진입") is False


class TestOrderLimitOnScheduledTrading:
    """★예약매매도 주문 한도를 지켜야 한다★

    5단계 검증(`order_validator`)은 수동 주문 API 에만 걸려 있었다. 예약매매는
    `order_engine` 큐를 타지 않고 어댑터를 직접 호출하므로 **한도 검사를 한 번도
    거치지 않았다.** 체험판 고객이 전략 하나로 한도의 수십 배를 주문할 수 있었다.
    """

    class _Live:
        is_mock = False

    class _Mock:
        is_mock = True

    class _S:
        user_id = 999_999           # 존재하지 않는 사용자 → 라이센스 없음 → trial 기준
        id = 999_999
        symbol = "005930"

    def _blocks(self, broker, qty, price):
        from app.engine.scheduled_strategy_engine import _limit_blocks_buy

        return _limit_blocks_buy(self._S(), broker, qty, price, "진입")

    def test_mock_is_never_limited(self):
        """모의투자에 한도를 걸 이유가 없다 — 연습이 막히면 안 된다."""
        assert self._blocks(self._Mock(), 1000, 1_000_000) is False

    def test_over_per_stock_limit_is_blocked(self):
        """trial 종목당 한도 50만원 — 1,000만원 주문은 막혀야 한다."""
        assert self._blocks(self._Live(), 100, 100_000) is True

    def test_within_limit_passes(self):
        """한도 안이면 그대로 통과한다 — 정상 주문을 막으면 안 된다."""
        assert self._blocks(self._Live(), 1, 10_000) is False

    @pytest.mark.parametrize("qty,price", [(0, 1000), (10, 0), (-5, 1000)])
    def test_zero_amount_is_not_blocked(self, qty, price):
        """금액이 0 이하면 판정 대상이 아니다(수량 계산 실패는 다른 곳에서 걸린다)."""
        assert self._blocks(self._Live(), qty, price) is False

    def test_counts_both_ledgers(self):
        """★일일 누적은 두 원장을 합산해야 한다★

        수동 주문은 `orders`, 예약매매는 `order_executions` 에 쌓인다.
        validator 의 Step3 는 `orders` 만 보므로 그대로 가져다 쓰면
        예약매매가 하루 종일 주문해도 누적이 0으로 잡힌다.

        ★2026-10-09 (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀) — 재는 자리를 옮겼다★
        합산식이 이 함수 안에 **인라인**으로만 있어서
        `GET /api/account/license` 가 「오늘 이미 쓴 금액」을 내려줄 수 없었다
        (그래서 등록 전 경고가 실제 누계로 «몇 차부터 막히는가» 를 말할 수
        없었다). 식을 `services/daily_buy_usage` 로 떼고 엔진이 그것을 읽는다.
        ★약속은 그대로다★ — ⟪두 원장을 합산한다⟫ 를 ⟪그 식이 있는 자리⟫ 에서
        재고, ⟪엔진이 그 식을 쓴다⟫ 를 여기서 함께 잰다(둘 중 하나만 재면
        엔진이 제 나름대로 세도 초록이 된다).
        """
        import inspect

        from app.engine.scheduled_strategy_engine import _limit_blocks_buy
        from app.services import daily_buy_usage

        src = inspect.getsource(_limit_blocks_buy)
        assert "daily_buy_used_krw" in src, "엔진이 합산식을 안 읽으면 한도가 무의미하다"

        shared = inspect.getsource(daily_buy_usage.daily_buy_used_krw)
        assert "OrderExecution" in shared, "예약매매 원장을 안 세면 한도가 무의미하다"
        assert "Order" in shared, "수동 주문 원장도 합산해야 실제 한도가 된다"

    def test_uses_shared_limit_table(self):
        """수동 주문과 같은 기준표를 쓴다 — 경로마다 한도가 다르면 안 된다."""
        import inspect

        from app.engine.scheduled_strategy_engine import _limit_blocks_buy

        assert "DEFAULT_LIMITS" in inspect.getsource(_limit_blocks_buy)

    def test_lookup_failure_does_not_block(self):
        """★한도를 못 재면 막지 않는다★

        조회 실패로 정상 주문까지 죽이면 고객 전략이 조용히 멈춘다.
        대신 반드시 로그로 표면화한다.
        """
        import inspect

        from app.engine.scheduled_strategy_engine import _limit_blocks_buy

        src = inspect.getsource(_limit_blocks_buy)
        assert "return False" in src.split("except Exception")[-1]
        assert "logger.warning" in src.split("except Exception")[-1]

    @pytest.mark.parametrize(
        "func_name", ["_execute_entry", "_execute_dca_add", "_split_buy_tranche"]
    )
    def test_every_buy_path_checks_limit(self, func_name):
        """매수 3경로 전부에 걸려야 한다 — 하나만 열려도 한도는 무의미하다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(getattr(eng, func_name))
        assert "_limit_blocks_buy" in src, f"{func_name} 이 한도 검사 없이 매수한다"

    def test_sell_paths_are_not_limited(self):
        """매도는 한도로 막지 않는다 — 포지션 정리를 막는 쪽이 더 위험하다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        for name in ("_execute_exit", "_execute_half_sell", "_split_sell_tranche"):
            src = inspect.getsource(getattr(eng, name))
            assert "_limit_blocks_buy" not in src, (
                f"{name} 에 매수 한도가 걸렸다 — 고객이 포지션을 못 판다"
            )

    def test_instance_manager_crypto_uses_registry(self):
        """★회귀 방지★ 코인 분기가 registry 를 우회하면 is_mock 이 무시된다."""
        import inspect

        # 어댑터를 실제로 만드는 곳은 InstanceManager 가 아니라 RuntimeInstance 다.
        from app.services.instance_manager import RuntimeInstance

        src = inspect.getsource(RuntimeInstance)
        start = src.find('elif ac == "crypto":')
        assert start != -1, "코인 분기를 찾지 못했다 — 테스트를 갱신하라"
        end = src.find('elif ac == "spot":', start)
        assert end != -1, "코인 분기의 끝을 찾지 못했다 — 테스트를 갱신하라"
        branch = src[start:end]
        assert "get_adapter_async" in branch, (
            "코인 분기가 registry 를 안 탄다 — 모의 인스턴스가 실거래소에 붙는다"
        )
        assert "is_mock=self.is_mock" in branch


class TestLiveOrderUnsupportedDisclosure:
    """★주문이 안 나가는 자산군은 그 사실을 고객에게 알려야 한다★ (§178)

    국내 선물·옵션은 어댑터가 `_LIVE_ORDER_ENABLED=False` 로 실주문 POST 를
    막아 두었다(미검증 스캐폴딩). 어댑터 자체는 "미전송" 을 정직하게 반환하지만,
    **등록·조건평가는 정상으로 돌아가서 고객 화면에는 '실행중' 으로 보인다.**
    조건이 맞아도 주문은 영원히 나가지 않는데 고객은 그것을 알 방법이 없었다.
    조용한 무동작은 장애와 구분되지 않는다.
    """

    def test_derivatives_are_listed(self):
        from app.api.routes.scheduled_strategy import LIVE_ORDER_UNSUPPORTED

        assert "kr_futures" in LIVE_ORDER_UNSUPPORTED
        assert "kr_options" in LIVE_ORDER_UNSUPPORTED
        for msg in LIVE_ORDER_UNSUPPORTED.values():
            assert "주문" in msg, "무엇이 안 되는지 문장에 드러나야 한다"

    def test_supported_asset_classes_are_not_flagged(self):
        """주식·코인은 정상 자산군이다 — 멀쩡한 전략에 경고를 붙이면 안 된다."""
        from app.api.routes.scheduled_strategy import LIVE_ORDER_UNSUPPORTED

        for ac in ("stock", "us_stock", "crypto", "spot", "futures"):
            assert ac not in LIVE_ORDER_UNSUPPORTED

    def test_adapter_still_refuses_live_order(self):
        """★고지를 붙였다고 실주문을 열어선 안 된다★ — 미검증 경로는 계속 차단."""
        from app.adapters import kis_derivatives_broker as kdb

        assert kdb._LIVE_ORDER_ENABLED is False, (
            "선물옵션 실주문이 검증 없이 열렸다 — 증거금·승수·만기 미검증 상태다"
        )

    def test_read_path_exposes_flag(self):
        """등록 시점 고지만으로는 부족하다 — 조회할 때마다 함께 내려줘야 한다."""
        import inspect

        from app.api.routes import scheduled_strategy as mod

        src = inspect.getsource(mod._to_dict)
        assert "live_order_supported" in src
        assert "live_order_notice" in src

    def test_registration_records_reason(self):
        """등록 즉시 last_check_note 에 사유를 남겨 화면이 바로 설명할 수 있게 한다."""
        import inspect

        from app.api.routes import scheduled_strategy as mod

        src = inspect.getsource(mod.create_scheduled)
        assert "LIVE_ORDER_UNSUPPORTED" in src
        assert "last_check_note" in src

    def test_registration_is_still_allowed(self):
        """★등록 자체는 막지 않는다★ — 기능 제거가 아니라 고지 추가다.

        조건 감시·기록은 실제로 동작하므로 준비 목적의 등록은 유효하다.
        실주문이 검증되면 표에서 빼기만 하면 된다.
        """
        from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

        pattern = ScheduledStrategyCreate.model_fields["asset_class"].metadata[0].pattern
        assert "kr_futures" in pattern
        assert "kr_options" in pattern


class TestFailuresAreNotSwallowed:
    """★실패를 조용히 삼키지 않는다★ (§178)

    예약매매 엔진에는 `except Exception: pass` 가 여러 곳 있었다. 의도 자체는
    옳다 — 부가 기능(감사로그·알림·점검기록)의 실패가 매매를 막아선 안 된다.
    문제는 **아무 흔적도 안 남긴다**는 것이었다:

      · 주문은 나갔는데 감사 기록만 없는 상태가 생겨도 아무도 모른다.
      · 고객이 "체결 알림을 못 받았다" 고 해도 발송을 시도했는지조차 알 수 없다.
      · 전략이 매 사이클 예외로 죽어도 로그 한 줄 없이 '실행중' 으로 보인다.

    삼키는 것은 그대로 두되(매매는 계속돼야 한다), 반드시 로그를 남긴다.
    """

    SWALLOW_SITES = [
        ("_trade_log", "감사 기록"),
        ("_record_check", "점검 기록"),
    ]

    @pytest.mark.parametrize("func_name,label", SWALLOW_SITES)
    def test_swallow_sites_log_the_failure(self, func_name, label):
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(getattr(eng, func_name))
        assert "except Exception:\n        pass" not in src, (
            f"{func_name}({label})이 실패를 흔적 없이 삼킨다"
        )
        assert "logger.warning" in src or "logger.error" in src, (
            f"{func_name}({label}) 실패가 어디에도 기록되지 않는다"
        )

    def test_engine_has_no_bare_silent_pass(self):
        """모듈 전체에 '기록 없는 except: pass' 가 남아 있지 않은지 훑는다.

        주석은 위반이 아니다 — 실제 코드 줄만 본다.
        """
        import inspect
        import re

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng)
        # `except ...:` 바로 다음 줄이 `pass` 인 패턴(사이에 로그 없음)
        offenders = re.findall(r"except[^\n]*:\n\s*pass\b", src)
        assert not offenders, (
            "실패를 흔적 없이 삼키는 곳이 남아 있다:\n" + "\n".join(offenders)
        )

    def test_gather_results_are_inspected(self):
        """★핵심★ `return_exceptions=True` 는 예외를 결과값으로 바꿀 뿐이다.

        아무도 결과를 안 보면 예외가 그대로 사라진다. 전략 하나가 매 사이클
        터져도 조용히 아무 일도 일어나지 않았고 고객은 '실행중' 만 봤다.
        """
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng)
        idx = src.find("return_exceptions=True")
        assert idx != -1, "gather 호출을 찾지 못했다 — 테스트를 갱신하라"
        after = src[idx:idx + 900]
        assert "isinstance(r, BaseException)" in after or "BaseException" in after, (
            "gather 결과를 검사하지 않는다 — 전략 예외가 흔적 없이 사라진다"
        )

    def test_one_strategy_failure_does_not_stop_others(self):
        """한 전략이 터져도 나머지는 계속 평가돼야 한다 — gather 는 유지."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng)
        assert "return_exceptions=True" in src, (
            "return_exceptions 를 빼면 전략 하나의 예외가 전체 사이클을 죽인다"
        )


class TestDuplicateOrderRace:
    """★멀티프로세스 이중주문 방지★ — 실자금이 두 번 빠지는 사고를 막는다.

    예약 계층은 이미 두 겹으로 막고 있었다:
      ① 멱등키(SHA256) + DB 유니크 제약
      ② qty 무관 선차단 — percent_balance 는 폴링마다 qty 가 달라져 '새 멱등키'가
         생기므로 키만으로는 부족하다(2026-07-09 검증에서 이미 지적·수정됨).

    그런데 ②는 SELECT 다. 백엔드가 **여러 프로세스로** 뜨면 두 프로세스가 동시에
    '차단 대상 없음' 을 보고 지나갈 수 있고, 그다음 reserve 는 서로 다른 qty →
    서로 다른 키를 만들어 **유니크 제약이 잡아주지 못한다.**
    창은 수 ms 로 좁지만 타이밍 논증에 기대지 않는다.
    """

    def test_post_insert_recheck_exists(self):
        """삽입 뒤 한 번 더 확인하는가 — SELECT 만으로는 창이 닫히지 않는다."""
        import inspect

        from app.engine.scheduled_strategy_engine import _reserve_or_skip

        src = inspect.getsource(_reserve_or_skip)
        # reserve 호출 '이후'에도 미확정 행 조회가 한 번 더 있어야 한다.
        after = src.split("reserve_execution(", 1)[-1]
        assert "find_unsettled_executions" in after, (
            "삽입 직후 경합 재확인이 없다 — 멀티프로세스에서 이중주문이 나갈 수 있다"
        )

    def test_tiebreak_is_deterministic(self):
        """★양쪽이 동시에 물러나면 주문이 아예 안 나간다★ — 결정론적 승자가 필요하다.

        id 최소값이 이기는 규칙이라 정확히 하나만 진행한다.
        """
        import inspect

        from app.engine.scheduled_strategy_engine import _reserve_or_skip

        src = inspect.getsource(_reserve_or_skip)
        assert "min(r.id for r in rivals)" in src, (
            "승자 결정 규칙이 없다 — 양쪽 다 물러나 주문이 유실될 수 있다"
        )

    def test_loser_row_is_kept_as_audit(self):
        """진 쪽 행을 지우지 않는다 — 무슨 일이 있었는지 남아야 한다(§178)."""
        import inspect

        from app.engine.scheduled_strategy_engine import _reserve_or_skip

        src = inspect.getsource(_reserve_or_skip)
        assert "DUPLICATE_RACE" in src, "경합 사유가 기록되지 않는다"
        assert "db.delete" not in src, "감사 행을 삭제하면 추적이 불가능해진다"

    def test_loser_status_does_not_block_future_retries(self):
        """진 쪽은 'rejected' 여야 한다 — 차단 상태로 두면 정당한 재시도까지 막힌다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._reserve_or_skip)
        idx = src.find("DUPLICATE_RACE")
        assert idx != -1
        before = src[max(0, idx - 400):idx]
        assert 'row.status = "rejected"' in before
        assert "rejected" not in eng._SKIP_ORDER_STATUSES, (
            "rejected 가 차단 상태면 경합에서 진 전략이 영영 재시도하지 못한다"
        )

    def test_qty_independent_precheck_still_present(self):
        """★기존 방어선을 지우지 않았는지★ — 선차단은 그대로 있어야 한다."""
        import inspect

        from app.engine.scheduled_strategy_engine import _reserve_or_skip

        src = inspect.getsource(_reserve_or_skip)
        before_reserve = src.split("reserve_execution(", 1)[0]
        assert "find_unsettled_executions" in before_reserve, (
            "qty 무관 선차단(2026-07-09 수정)이 사라졌다"
        )

    def test_idempotency_key_has_no_timestamp(self):
        """키에 시각이 들어가면 재시도마다 키가 달라져 멱등이 무의미해진다."""
        from app.services.order_reservation import execution_idempotency_key

        a = execution_idempotency_key(1, "BUY", "entry", "2026-08-18", 10.0)
        b = execution_idempotency_key(1, "BUY", "entry", "2026-08-18", 10.0)
        assert a == b, "같은 입력인데 키가 다르다 — 멱등성이 깨진다"
        c = execution_idempotency_key(1, "BUY", "entry", "2026-08-19", 10.0)
        assert a != c, "거래일이 다르면 정당한 재실행이므로 키가 달라야 한다"
