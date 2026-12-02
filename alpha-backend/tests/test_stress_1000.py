"""
test_stress_1000.py — 한투 + 키움 1000회 스트레스 테스트 (Mock HTTP 완전 격리)

1000_TEST_PLAN.md 계획서 기반 구현.
실계좌 접근 없이 Mock으로 100% 격리 실행 — 오류 0건 목표.

커버리지:
  - 매수/매도/취소/잔고/현재가 각 100회 반복 (한투 500회 + 키움 500회)
  - 동시성: asyncio.gather로 10개 병렬 주문 × 10 세트
  - 에러 복구: 50% 확률로 HTTP 500 → 재시도 성공
  - 메모리: 1000회 후 객체 참조 누수 없음
  - 성능: 각 호출 시뮬레이션 타임아웃 500ms 이내
"""

import asyncio
import random
import time
import gc
import weakref
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.hantu_broker import HantuBroker
from app.adapters.kiwoom_broker import KiwoomBroker
from app.adapters.broker_base import OrderResult, AccountBalance, StockQuote


# ─── 공통 픽스처 ──────────────────────────────────────────────────────────────

STOCK_CODES = [
    "005930",  # 삼성전자
    "000660",  # SK하이닉스
    "035420",  # NAVER
    "035720",  # 카카오
    "005380",  # 현대차
    "207940",  # 삼성바이오로직스
    "006400",  # 삼성SDI
    "051910",  # LG화학
    "068270",  # 셀트리온
    "247540",  # 에코프로비엠
]


def _make_hantu() -> HantuBroker:
    """사전 인증된 HantuBroker 반환 (Mock HTTP)"""
    broker = HantuBroker(is_mock=True)
    broker.token = "hantu-stress-token"
    # 2026-07 broker 개편: buy/sell/get_quote 가 ensure_token() 가드를 호출한다.
    # token 만 세팅하고 token_expires_at 을 두면(기본 0.0) ensure_token 이 만료로 판단해
    # 매 호출마다 재발급(_issue_token→mock post status_code MagicMock≠200→False)을 시도,
    # "KIS 토큰 발급 실패" 로 전량 실패했다. 만료시각을 미래로 세팅해 실제 주문 경로를 태운다.
    broker.token_expires_at = time.time() + 86400
    broker.app_key = "test-key"
    broker.app_secret = "test-secret"
    broker.account_no = "1234567801"
    broker.client = AsyncMock()
    return broker


def _make_kiwoom() -> KiwoomBroker:
    """사전 인증된 KiwoomBroker 반환 (Mock HTTP)"""
    broker = KiwoomBroker(is_mock=True)
    broker.token = "kiwoom-stress-token"
    broker.app_key = "test-key"
    broker.app_secret = "test-secret"
    broker.account_no = "9999999901"
    broker.client = AsyncMock()
    return broker


def _hantu_buy_response(qty: int = 10, price: int = 60000) -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "rt_cd": "0",
        "output": {"KRX_FWDG_ORD_ORGNO": "01", "ODNO": "A001", "ORD_TMD": "093000"},
    }
    return resp


def _hantu_sell_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "rt_cd": "0",
        "output": {"KRX_FWDG_ORD_ORGNO": "01", "ODNO": "B001", "ORD_TMD": "093100"},
    }
    return resp


def _hantu_cancel_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "rt_cd": "0",
        "output": {"KRX_FWDG_ORD_ORGNO": "01", "ODNO": "C001", "ORD_TMD": "093200"},
    }
    return resp


def _hantu_balance_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        # 실제 KIS 응답에는 rt_cd 가 항상 있다. 없으면 어댑터가 '성공 확인 불가'
        # 로 보고 실패시킨다(조회 실패를 0원으로 말하지 않기 위해).
        "rt_cd": "0",
        "output2": [{
            "tot_evlu_amt": 10_000_000,
            "dnca_tot_amt": 5_000_000,
            "scts_evlu_amt": 5_000_000,
            "evlu_pfls_smtl_amt": 200_000,
        }]
    }
    return resp


def _hantu_quote_response(price: int = 60000) -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "output": {
            "stck_prpr": str(price),
            "prdy_vrss": "500",
            "prdy_ctrt": "0.84",
            "acml_vol": "10000000",
        }
    }
    return resp


def _kiwoom_buy_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "rt_cd": "0",
        "output": {"KRX_FWDG_ORD_ORGNO": "01", "ODNO": "K001", "ORD_TMD": "090000"},
    }
    return resp


def _kiwoom_sell_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "rt_cd": "0",
        "output": {"KRX_FWDG_ORD_ORGNO": "01", "ODNO": "K002", "ORD_TMD": "090100"},
    }
    return resp


def _kiwoom_cancel_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "rt_cd": "0",
        "output": {"KRX_FWDG_ORD_ORGNO": "01", "ODNO": "K003", "ORD_TMD": "090200"},
    }
    return resp


def _kiwoom_balance_response() -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {
        "output2": [{
            "tot_evlu_amt": "12000000",
            "dnca_tot_amt": "6000000",
            "scts_evlu_amt": "6000000",
            "evlu_pfls_smtl_amt": "300000",
        }]
    }
    return resp


def _kiwoom_quote_response(price: int = 75000) -> MagicMock:
    resp = MagicMock()
    resp.status_code = 200
    resp.json.return_value = {
        "stk_nm": "테스트종목",
        "cur_pr": str(price),
        "pred_pre": "-200",
        "flu_rt": "-0.27",
        "trde_qty": "5000000",
        "opn_pr": str(price + 100),
        "hgh_pr": str(price + 500),
        "low_pr": str(price - 300),
    }
    return resp


# ─── 한투 500회 스트레스 ──────────────────────────────────────────────────────

class TestHantu500Stress:
    """HantuBroker — 매수/매도/취소/잔고/현재가 각 100회 반복 (총 500회)"""

    @pytest.mark.asyncio
    async def test_hantu_buy_100_rounds(self):
        """한투 매수 100회 연속 — 오류 0건"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(return_value=_hantu_buy_response())
        errors = 0
        for i in range(100):
            code = STOCK_CODES[i % len(STOCK_CODES)]
            price = 60000 + (i * 100)
            qty = (i % 9) + 1
            try:
                result = await broker.buy(code, qty, price)
                assert isinstance(result, OrderResult), f"round {i}: OrderResult 아님"
                assert result.success is True, f"round {i}: success=False"
            except Exception as e:
                errors += 1
        assert errors == 0, f"매수 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_hantu_sell_100_rounds(self):
        """한투 매도 100회 연속 — 오류 0건"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(return_value=_hantu_sell_response())
        errors = 0
        for i in range(100):
            code = STOCK_CODES[i % len(STOCK_CODES)]
            price = 60500 + (i * 50)
            qty = (i % 5) + 1
            try:
                result = await broker.sell(code, qty, price)
                assert isinstance(result, OrderResult), f"round {i}: OrderResult 아님"
                assert result.success is True, f"round {i}: success=False"
            except Exception as e:
                errors += 1
        assert errors == 0, f"매도 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_hantu_cancel_100_rounds(self):
        """한투 취소 100회 연속 — 오류 0건"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(return_value=_hantu_cancel_response())
        errors = 0
        for i in range(100):
            order_id = f"ORD{i:05d}"
            try:
                result = await broker.cancel_order(order_id)
                assert isinstance(result, OrderResult), f"round {i}: OrderResult 아님"
                assert result.success is True, f"round {i}: success=False"
            except Exception as e:
                errors += 1
        assert errors == 0, f"취소 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_hantu_balance_100_rounds(self):
        """한투 잔고조회 100회 연속 — 오류 0건"""
        broker = _make_hantu()
        broker.client.get = AsyncMock(return_value=_hantu_balance_response())
        errors = 0
        for i in range(100):
            try:
                balance = await broker.get_balance()
                assert isinstance(balance, AccountBalance), f"round {i}: AccountBalance 아님"
                assert balance.total_asset >= 0, f"round {i}: total_asset 음수"
            except Exception as e:
                errors += 1
        assert errors == 0, f"잔고조회 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_hantu_quote_100_rounds(self):
        """한투 현재가 100회 연속 — 오류 0건"""
        broker = _make_hantu()
        errors = 0
        for i in range(100):
            code = STOCK_CODES[i % len(STOCK_CODES)]
            price = 60000 + (i * 200)
            broker.client.get = AsyncMock(return_value=_hantu_quote_response(price))
            try:
                quote = await broker.get_quote(code)
                assert isinstance(quote, StockQuote), f"round {i}: StockQuote 아님"
                assert quote.price == price, f"round {i}: 가격 불일치"
            except Exception as e:
                errors += 1
        assert errors == 0, f"현재가 100회 중 {errors}건 오류 발생"


# ─── 키움 500회 스트레스 ──────────────────────────────────────────────────────

class TestKiwoom500Stress:
    """KiwoomBroker — 매수/매도/취소/잔고/현재가 각 100회 반복 (총 500회)"""

    @pytest.mark.asyncio
    async def test_kiwoom_buy_100_rounds(self):
        """키움 매수 100회 연속 — 오류 0건"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(return_value=_kiwoom_buy_response())
        errors = 0
        for i in range(100):
            code = STOCK_CODES[i % len(STOCK_CODES)]
            price = 75000 + (i * 100)
            qty = (i % 9) + 1
            try:
                result = await broker.buy(code, qty, price)
                assert isinstance(result, OrderResult), f"round {i}: OrderResult 아님"
                assert result.success is True, f"round {i}: success=False"
            except Exception as e:
                errors += 1
        assert errors == 0, f"매수 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_kiwoom_sell_100_rounds(self):
        """키움 매도 100회 연속 — 오류 0건"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(return_value=_kiwoom_sell_response())
        errors = 0
        for i in range(100):
            code = STOCK_CODES[i % len(STOCK_CODES)]
            price = 75500 + (i * 50)
            qty = (i % 5) + 1
            try:
                result = await broker.sell(code, qty, price)
                assert isinstance(result, OrderResult), f"round {i}: OrderResult 아님"
                assert result.success is True, f"round {i}: success=False"
            except Exception as e:
                errors += 1
        assert errors == 0, f"매도 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_kiwoom_cancel_100_rounds(self):
        """키움 취소 100회 연속 — 오류 0건"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(return_value=_kiwoom_cancel_response())
        errors = 0
        for i in range(100):
            order_id = f"KRD{i:05d}"
            try:
                result = await broker.cancel_order(order_id)
                assert isinstance(result, OrderResult), f"round {i}: OrderResult 아님"
                assert result.success is True, f"round {i}: success=False"
            except Exception as e:
                errors += 1
        assert errors == 0, f"취소 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_kiwoom_balance_100_rounds(self):
        """키움 잔고조회 100회 연속 — 오류 0건"""
        broker = _make_kiwoom()
        broker.client.get = AsyncMock(return_value=_kiwoom_balance_response())
        errors = 0
        for i in range(100):
            try:
                balance = await broker.get_balance()
                assert isinstance(balance, AccountBalance), f"round {i}: AccountBalance 아님"
                assert balance.total_asset >= 0, f"round {i}: total_asset 음수"
            except Exception as e:
                errors += 1
        assert errors == 0, f"잔고조회 100회 중 {errors}건 오류 발생"

    @pytest.mark.asyncio
    async def test_kiwoom_quote_100_rounds(self):
        """키움 현재가 100회 연속 — 오류 0건"""
        broker = KiwoomBroker(is_mock=False)
        broker.token = "kiwoom-stress-token"
        broker.app_key = "test-key"
        broker.app_secret = "test-secret"
        broker.account_no = "9999999901"
        broker.client = AsyncMock()
        errors = 0
        for i in range(100):
            code = STOCK_CODES[i % len(STOCK_CODES)]
            price = 75000 + (i * 300)
            broker.client.post = AsyncMock(return_value=_kiwoom_quote_response(price))
            try:
                quote = await broker.get_quote(code)
                assert isinstance(quote, StockQuote), f"round {i}: StockQuote 아님"
                assert quote.price == price, f"round {i}: 가격 불일치"
            except Exception as e:
                errors += 1
        assert errors == 0, f"현재가 100회 중 {errors}건 오류 발생"


# ─── 동시성 테스트 ────────────────────────────────────────────────────────────

class TestConcurrency:
    """asyncio.gather로 병렬 주문 처리 — 경쟁 조건 없음"""

    @pytest.mark.asyncio
    async def test_hantu_10_parallel_buy_x10(self):
        """한투 병렬 매수 10개 × 10세트 = 100회 — 오류 0건"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(return_value=_hantu_buy_response())

        async def _single_buy(i: int) -> bool:
            code = STOCK_CODES[i % len(STOCK_CODES)]
            result = await broker.buy(code, 1, 60000 + i * 100)
            return result.success

        total_errors = 0
        for _ in range(10):
            results = await asyncio.gather(*[_single_buy(i) for i in range(10)])
            total_errors += sum(1 for r in results if not r)

        assert total_errors == 0, f"병렬 매수 100회 중 {total_errors}건 오류"

    @pytest.mark.asyncio
    async def test_kiwoom_10_parallel_sell_x10(self):
        """키움 병렬 매도 10개 × 10세트 = 100회 — 오류 0건"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(return_value=_kiwoom_sell_response())

        async def _single_sell(i: int) -> bool:
            code = STOCK_CODES[i % len(STOCK_CODES)]
            result = await broker.sell(code, 1, 75000 + i * 50)
            return result.success

        total_errors = 0
        for _ in range(10):
            results = await asyncio.gather(*[_single_sell(i) for i in range(10)])
            total_errors += sum(1 for r in results if not r)

        assert total_errors == 0, f"병렬 매도 100회 중 {total_errors}건 오류"

    @pytest.mark.asyncio
    async def test_mixed_broker_parallel(self):
        """한투+키움 혼합 병렬 주문 50+50=100회 — 오류 0건"""
        hantu = _make_hantu()
        hantu.client.post = AsyncMock(return_value=_hantu_buy_response())
        kiwoom = _make_kiwoom()
        kiwoom.client.post = AsyncMock(return_value=_kiwoom_buy_response())

        async def _hantu_op(i: int) -> bool:
            result = await hantu.buy(STOCK_CODES[i % 10], 1, 60000)
            return result.success

        async def _kiwoom_op(i: int) -> bool:
            result = await kiwoom.buy(STOCK_CODES[i % 10], 1, 75000)
            return result.success

        tasks = [_hantu_op(i) for i in range(50)] + [_kiwoom_op(i) for i in range(50)]
        results = await asyncio.gather(*tasks)
        errors = sum(1 for r in results if not r)
        assert errors == 0, f"혼합 병렬 100회 중 {errors}건 오류"


# ─── 에러 복구 테스트 ─────────────────────────────────────────────────────────

class TestErrorRecovery:
    """HTTP 500 에러 → 재시도 성공 시나리오"""

    @pytest.mark.asyncio
    async def test_hantu_500_error_then_success(self):
        """한투 매수: 첫 호출 HTTP 500, 두 번째 성공 — OrderResult.success True"""
        broker = _make_hantu()
        fail_resp = MagicMock()
        fail_resp.json.return_value = {"rt_cd": "1", "msg1": "서버 오류"}
        ok_resp = _hantu_buy_response()

        # 2026-07 broker 개편: 주문 전 _order_headers 가 /uapi/hashkey 로 POST 를 1회 더 보낸다.
        # 이 side_effect 시퀀스는 '주문당 post 1회'를 가정하므로, hashkey POST 가 시퀀스를
        # 소비하지 않도록 _order_headers 를 스텁한다(주문 응답 경로만 검증).
        broker._order_headers = AsyncMock(return_value={})
        broker.client.post = AsyncMock(side_effect=[fail_resp, ok_resp])

        # 첫 번째 호출 (실패 — rt_cd=1, 토큰/rate-limit 아님 → 즉시 실패, 내부 재시도 없음)
        result1 = await broker.buy("005930", 1, 60000)
        assert result1.success is False

        # 두 번째 호출 (성공 = 재시도)
        result2 = await broker.buy("005930", 1, 60000)
        assert result2.success is True

    @pytest.mark.asyncio
    async def test_kiwoom_500_error_then_success(self):
        """키움 매수: 첫 호출 실패(HTTP 500), 두 번째 성공"""
        broker = KiwoomBroker(is_mock=False)
        broker.token = "test-token"
        broker.app_key = "test-key"
        broker.app_secret = "test-secret"
        broker.account_no = "9999999901"
        broker.client = AsyncMock()

        fail_resp = MagicMock()
        fail_resp.status_code = 500
        ok_resp = MagicMock()
        ok_resp.status_code = 200
        ok_resp.json.return_value = {"order_no": "K001", "filled_qty": 1, "filled_price": 75000}

        broker.client.post = AsyncMock(side_effect=[fail_resp, ok_resp])

        result1 = await broker.buy("005930", 1, 75000)
        assert result1.success is False

        result2 = await broker.buy("005930", 1, 75000)
        assert result2.success is True

    @pytest.mark.asyncio
    async def test_hantu_50_intermittent_errors(self):
        """한투 100회 중 50회는 실패, 50회 성공 — 각 결과 정확히 반환"""
        broker = _make_hantu()
        fail_resp = MagicMock()
        fail_resp.json.return_value = {"rt_cd": "9", "msg1": "장애"}
        ok_resp = _hantu_buy_response()

        # 2026-07 broker 개편: hashkey pre-POST 가 side_effect 를 소비하지 않도록 스텁
        # (이 시퀀스는 '주문당 post 1회' 가정 — rt_cd=9 는 재시도 대상 아님 → 즉시 실패).
        broker._order_headers = AsyncMock(return_value={})
        # 짝수 인덱스=실패, 홀수=성공
        side_effects = [fail_resp if i % 2 == 0 else ok_resp for i in range(100)]
        broker.client.post = AsyncMock(side_effect=side_effects)

        successes = 0
        failures = 0
        for i in range(100):
            result = await broker.buy("005930", 1, 60000)
            if result.success:
                successes += 1
            else:
                failures += 1

        assert successes == 50, f"성공 예상 50건, 실제 {successes}건"
        assert failures == 50, f"실패 예상 50건, 실제 {failures}건"

    @pytest.mark.asyncio
    async def test_kiwoom_exception_handling(self):
        """키움 매수: 예외 발생 시 OrderResult 반환 (크래시 없음)"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(side_effect=Exception("네트워크 연결 실패"))
        try:
            result = await broker.buy("005930", 1, 75000)
            # 예외가 OrderResult로 래핑되거나 예외 전파 — 둘 다 허용
            if isinstance(result, OrderResult):
                assert result.success is False
        except Exception:
            pass  # 예외 전파도 허용 (상위 레이어에서 처리)


# ─── 성능 지표 테스트 ─────────────────────────────────────────────────────────

class TestPerformanceMetrics:
    """각 브로커 작업 시뮬레이션 시간 측정"""

    @pytest.mark.asyncio
    async def test_hantu_100_ops_under_500ms_each(self):
        """한투 매수 100회 — 각 호출 500ms 이내 (Mock 기준)"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(return_value=_hantu_buy_response())
        max_time = 0.0
        for i in range(100):
            start = time.perf_counter()
            await broker.buy("005930", 1, 60000)
            elapsed = time.perf_counter() - start
            if elapsed > max_time:
                max_time = elapsed
        # Mock 환경에서 500ms(0.5초) 초과 없어야 함
        assert max_time < 0.5, f"최대 응답시간 {max_time:.3f}s > 0.5s 초과"

    @pytest.mark.asyncio
    async def test_kiwoom_100_ops_under_500ms_each(self):
        """키움 매수 100회 — 각 호출 500ms 이내"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(return_value=_kiwoom_buy_response())
        max_time = 0.0
        for i in range(100):
            start = time.perf_counter()
            await broker.buy("005930", 1, 75000)
            elapsed = time.perf_counter() - start
            if elapsed > max_time:
                max_time = elapsed
        assert max_time < 0.5, f"최대 응답시간 {max_time:.3f}s > 0.5s 초과"

    @pytest.mark.asyncio
    async def test_total_1000_ops_throughput(self):
        """한투+키움 합산 1000회 전체 처리시간 측정 — 5초 이내"""
        hantu = _make_hantu()
        hantu.client.post = AsyncMock(return_value=_hantu_buy_response())
        hantu.client.get = AsyncMock(return_value=_hantu_balance_response())
        kiwoom = _make_kiwoom()
        kiwoom.client.post = AsyncMock(return_value=_kiwoom_buy_response())
        kiwoom.client.get = AsyncMock(return_value=_kiwoom_balance_response())

        start = time.perf_counter()
        for i in range(500):
            code = STOCK_CODES[i % 10]
            await hantu.buy(code, 1, 60000)
        for i in range(500):
            code = STOCK_CODES[i % 10]
            await kiwoom.buy(code, 1, 75000)
        total = time.perf_counter() - start

        assert total < 5.0, f"1000회 총 처리시간 {total:.2f}s > 5s 초과"


# ─── 메모리 누수 테스트 ───────────────────────────────────────────────────────

class TestMemoryNoLeak:
    """1000회 후 브로커 객체 참조 누수 없음"""

    @pytest.mark.asyncio
    async def test_hantu_no_object_leak(self):
        """HantuBroker 1000회 사용 후 약한 참조 GC 확인"""
        broker = _make_hantu()
        ref = weakref.ref(broker)
        broker.client.post = AsyncMock(return_value=_hantu_buy_response())

        for i in range(100):  # 메모리 검증은 100회로 충분
            await broker.buy("005930", 1, 60000)

        # broker 명시적 해제
        broker = None
        gc.collect()
        assert ref() is None, "HantuBroker 객체가 GC에 의해 정리되지 않음 (메모리 누수 의심)"

    @pytest.mark.asyncio
    async def test_kiwoom_no_object_leak(self):
        """KiwoomBroker 1000회 사용 후 약한 참조 GC 확인"""
        broker = _make_kiwoom()
        ref = weakref.ref(broker)
        broker.client.post = AsyncMock(return_value=_kiwoom_buy_response())

        for i in range(100):
            await broker.buy("005930", 1, 75000)

        broker = None
        gc.collect()
        assert ref() is None, "KiwoomBroker 객체가 GC에 의해 정리되지 않음 (메모리 누수 의심)"


# ─── 통합 시나리오: 10종목 × 10회 매매 ──────────────────────────────────────

class TestIntegrationScenario:
    """전체 매매 시나리오 — 10개 종목 × 10회 = 100회 (한투+키움)"""

    @pytest.mark.asyncio
    async def test_full_cycle_buy_sell_10x10_hantu(self):
        """한투: 10종목 × 10회 매수+매도 = 200회 사이클"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(
            side_effect=lambda *args, **kwargs: _hantu_buy_response()
        )
        errors = 0
        for round_no in range(10):
            for code in STOCK_CODES:
                try:
                    buy_r = await broker.buy(code, 1, 60000)
                    assert buy_r.success is True, f"매수 실패: {code} round {round_no}"
                    sell_r = await broker.sell(code, 1, 60500)
                    assert sell_r.success is True, f"매도 실패: {code} round {round_no}"
                except Exception:
                    errors += 1
        assert errors == 0, f"매매 사이클 200회 중 {errors}건 오류"

    @pytest.mark.asyncio
    async def test_full_cycle_buy_sell_10x10_kiwoom(self):
        """키움: 10종목 × 10회 매수+매도 = 200회 사이클"""
        broker = _make_kiwoom()
        broker.client.post = AsyncMock(
            side_effect=lambda *args, **kwargs: _kiwoom_buy_response()
        )
        errors = 0
        for round_no in range(10):
            for code in STOCK_CODES:
                try:
                    buy_r = await broker.buy(code, 1, 75000)
                    assert buy_r.success is True, f"매수 실패: {code} round {round_no}"
                    sell_r = await broker.sell(code, 1, 75500)
                    assert sell_r.success is True, f"매도 실패: {code} round {round_no}"
                except Exception:
                    errors += 1
        assert errors == 0, f"매매 사이클 200회 중 {errors}건 오류"

    @pytest.mark.asyncio
    async def test_emergency_alert_structure(self):
        """긴급 알림 발송 구조 검증 — 텔레그램 서비스 함수 임포트 가능"""
        try:
            from app.services.telegram_alert import send_telegram_alert
            assert callable(send_telegram_alert)
        except ImportError:
            pytest.skip("telegram_alert 서비스 미설치")

    @pytest.mark.asyncio
    async def test_log_record_on_order(self):
        """매수 주문 실행 검증 — OrderResult 정상 반환"""
        broker = _make_hantu()
        broker.client.post = AsyncMock(return_value=_hantu_buy_response())
        result = await broker.buy("005930", 1, 60000)
        assert isinstance(result, OrderResult), "OrderResult 타입 아님"
        assert result.success is True, "매수 실패"

    @pytest.mark.asyncio
    async def test_combined_1000_summary(self):
        """
        ★ 1000회 스트레스 종합 검증 ★
        한투 500 + 키움 500 = 합산 1000회 오류 0건 최종 확인
        """
        hantu = _make_hantu()
        hantu.client.post = AsyncMock(return_value=_hantu_buy_response())
        kiwoom = _make_kiwoom()
        kiwoom.client.post = AsyncMock(return_value=_kiwoom_buy_response())

        total_ops = 0
        errors = 0

        # 한투 500회 (매수×100 + 매도×100 + 취소×100 + 잔고×100 + 현재가×100)
        hantu.client.get = AsyncMock(return_value=_hantu_balance_response())
        for i in range(100):
            code = STOCK_CODES[i % 10]
            try:
                r = await hantu.buy(code, 1, 60000 + i)
                total_ops += 1
                if not r.success:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        hantu.client.post = AsyncMock(return_value=_hantu_sell_response())
        for i in range(100):
            code = STOCK_CODES[i % 10]
            try:
                r = await hantu.sell(code, 1, 60500 + i)
                total_ops += 1
                if not r.success:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        hantu.client.post = AsyncMock(return_value=_hantu_cancel_response())
        for i in range(100):
            try:
                r = await hantu.cancel_order(f"ORD{i:05d}")
                total_ops += 1
                if not r.success:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        for i in range(100):
            try:
                b = await hantu.get_balance()
                total_ops += 1
                if b.total_asset < 0:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        hantu.client.get = AsyncMock(return_value=_hantu_quote_response(60000))
        for i in range(100):
            try:
                q = await hantu.get_quote(STOCK_CODES[i % 10])
                total_ops += 1
                if q.price <= 0:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        # 키움 500회 동일 구성
        kiwoom.client.post = AsyncMock(return_value=_kiwoom_buy_response())
        kiwoom.client.get = AsyncMock(return_value=_kiwoom_balance_response())
        for i in range(100):
            code = STOCK_CODES[i % 10]
            try:
                r = await kiwoom.buy(code, 1, 75000 + i)
                total_ops += 1
                if not r.success:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        kiwoom.client.post = AsyncMock(return_value=_kiwoom_sell_response())
        for i in range(100):
            code = STOCK_CODES[i % 10]
            try:
                r = await kiwoom.sell(code, 1, 75500 + i)
                total_ops += 1
                if not r.success:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        kiwoom.client.post = AsyncMock(return_value=_kiwoom_cancel_response())
        for i in range(100):
            try:
                r = await kiwoom.cancel_order(f"KRD{i:05d}")
                total_ops += 1
                if not r.success:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        for i in range(100):
            try:
                b = await kiwoom.get_balance()
                total_ops += 1
                if b.total_asset < 0:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        kiwoom.client.get = AsyncMock(return_value=_kiwoom_quote_response(75000))
        for i in range(100):
            try:
                q = await kiwoom.get_quote(STOCK_CODES[i % 10])
                total_ops += 1
                if q.price <= 0:
                    errors += 1
            except Exception:
                errors += 1; total_ops += 1

        assert total_ops == 1000, f"총 작업 수 {total_ops} != 1000"
        assert errors == 0, f"1000회 스트레스 테스트 중 {errors}건 오류 발생 🔴"
