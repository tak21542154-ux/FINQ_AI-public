"""
알파시스템 부하 테스트 (Load Test)
────────────────────────────────────────────────────────────────
시나리오: 동시 100명이 주문 API 호출
측정: 응답시간(p50/p95/p99), 초당 처리량(RPS), 에러율
Mock 서버로 자체 실행 가능 (실제 DB/서버 불필요)
────────────────────────────────────────────────────────────────

실행 방법:
  pytest tests/test_load.py -v -s
  또는 직접 실행:
  python tests/test_load.py
"""

import asyncio
import time
import statistics
import json
import random
from typing import List, Dict, Any
from unittest.mock import patch, AsyncMock, MagicMock

import pytest

# ────────────────────────────────────────────────────────────────────────────
# Mock 설정
# ────────────────────────────────────────────────────────────────────────────
CONCURRENCY = 100          # 동시 사용자 수
REQUESTS_PER_USER = 3      # 사용자당 요청 수
TOTAL_REQUESTS = CONCURRENCY * REQUESTS_PER_USER

# 응답 지연 시뮬레이션 (ms): min=10, max=150
MIN_LATENCY_MS = 10
MAX_LATENCY_MS = 150

# 에러 시뮬레이션 비율 (0.02 = 2%)
SIMULATED_ERROR_RATE = 0.02

STOCK_CODES = ["005930", "000660", "035420", "051910", "035720"]
ORDER_TYPES = ["BUY", "SELL"]


# ────────────────────────────────────────────────────────────────────────────
# Mock 주문 API 클라이언트
# ────────────────────────────────────────────────────────────────────────────
class MockOrderAPIClient:
    """실제 HTTP 없이 비즈니스 로직과 지연만 시뮬레이션하는 Mock 클라이언트."""

    def __init__(self, user_id: int):
        self.user_id = user_id
        self.token = f"mock-token-{user_id}"

    async def post_order(self, stock_code: str, price: int, quantity: int, order_type: str) -> Dict[str, Any]:
        """주문 API 호출 시뮬레이션."""
        # 네트워크 + 서버 처리 지연 시뮬레이션
        delay = random.uniform(MIN_LATENCY_MS, MAX_LATENCY_MS) / 1000.0
        await asyncio.sleep(delay)

        # 에러 시뮬레이션
        if random.random() < SIMULATED_ERROR_RATE:
            raise RuntimeError(f"[MOCK] Server Error 500: Internal Server Error (user={self.user_id})")

        return {
            "order_number": f"ORD{random.randint(100000000000, 999999999999)}",
            "status": "PENDING",
            "stock_code": stock_code,
            "price": price,
            "quantity": quantity,
            "order_type": order_type,
            "user_id": self.user_id,
            "disclaimer": "본 서비스는 투자 자문이 아니며, 투자 판단은 사용자 본인의 책임입니다.",
        }


# ────────────────────────────────────────────────────────────────────────────
# 부하 테스트 러너
# ────────────────────────────────────────────────────────────────────────────
class LoadTestResult:
    def __init__(self):
        self.latencies: List[float] = []
        self.errors: List[str] = []
        self.success_count: int = 0
        self.error_count: int = 0
        self.start_time: float = 0.0
        self.end_time: float = 0.0

    @property
    def total_requests(self) -> int:
        return self.success_count + self.error_count

    @property
    def elapsed_seconds(self) -> float:
        return self.end_time - self.start_time

    @property
    def rps(self) -> float:
        """초당 처리량 (Requests Per Second)."""
        if self.elapsed_seconds == 0:
            return 0.0
        return self.total_requests / self.elapsed_seconds

    @property
    def error_rate(self) -> float:
        if self.total_requests == 0:
            return 0.0
        return self.error_count / self.total_requests

    def percentile(self, p: float) -> float:
        """지연 시간의 p번째 백분위수 (ms 단위로 반환)."""
        if not self.latencies:
            return 0.0
        sorted_latencies = sorted(self.latencies)
        index = int(len(sorted_latencies) * p / 100)
        index = min(index, len(sorted_latencies) - 1)
        return sorted_latencies[index] * 1000.0  # seconds → ms

    def print_report(self):
        print("\n" + "=" * 60)
        print("  📊 알파시스템 부하 테스트 결과")
        print("=" * 60)
        print(f"  총 요청 수       : {self.total_requests:,}")
        print(f"  성공             : {self.success_count:,}")
        print(f"  실패             : {self.error_count:,}")
        print(f"  에러율           : {self.error_rate * 100:.2f}%")
        print(f"  소요 시간        : {self.elapsed_seconds:.2f}s")
        print(f"  초당 처리량(RPS) : {self.rps:.1f} req/s")
        print("-" * 60)
        if self.latencies:
            print(f"  응답시간 p50     : {self.percentile(50):.1f} ms")
            print(f"  응답시간 p95     : {self.percentile(95):.1f} ms")
            print(f"  응답시간 p99     : {self.percentile(99):.1f} ms")
            print(f"  응답시간 평균    : {statistics.mean(self.latencies) * 1000:.1f} ms")
            print(f"  응답시간 최대    : {max(self.latencies) * 1000:.1f} ms")
        print("=" * 60)


async def simulate_user(user_id: int, result: LoadTestResult, semaphore: asyncio.Semaphore, requests_per_user: int = REQUESTS_PER_USER):
    """단일 사용자의 주문 시나리오 실행."""
    client = MockOrderAPIClient(user_id=user_id)

    for _ in range(requests_per_user):
        stock_code = random.choice(STOCK_CODES)
        price = random.randint(50000, 80000)
        quantity = random.randint(1, 10)
        order_type = random.choice(ORDER_TYPES)

        async with semaphore:
            start = time.perf_counter()
            try:
                await client.post_order(
                    stock_code=stock_code,
                    price=price,
                    quantity=quantity,
                    order_type=order_type,
                )
                elapsed = time.perf_counter() - start
                result.latencies.append(elapsed)
                result.success_count += 1
            except Exception as e:
                elapsed = time.perf_counter() - start
                result.latencies.append(elapsed)
                result.error_count += 1
                result.errors.append(str(e))


async def run_load_test(
    concurrency: int = CONCURRENCY,
    requests_per_user: int = REQUESTS_PER_USER,
) -> LoadTestResult:
    """메인 부하 테스트 실행 함수."""
    result = LoadTestResult()
    semaphore = asyncio.Semaphore(concurrency)

    tasks = [
        simulate_user(user_id=i, result=result, semaphore=semaphore, requests_per_user=requests_per_user)
        for i in range(1, concurrency + 1)
    ]

    result.start_time = time.perf_counter()
    await asyncio.gather(*tasks, return_exceptions=True)
    result.end_time = time.perf_counter()

    return result


# ────────────────────────────────────────────────────────────────────────────
# pytest 테스트 케이스
# ────────────────────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_load_order_api():
    """
    동시 100명이 주문 API를 호출하는 부하 테스트.
    SLA 기준:
      - p95 응답시간 < 500ms
      - 에러율 < 5%
      - RPS > 50
    """
    result = await run_load_test(concurrency=CONCURRENCY, requests_per_user=REQUESTS_PER_USER)
    result.print_report()

    # ── SLA 검증 ─────────────────────────────────────────────────────
    assert result.total_requests == TOTAL_REQUESTS, (
        f"요청 수 불일치: {result.total_requests} != {TOTAL_REQUESTS}"
    )
    assert result.error_rate < 0.05, (
        f"에러율 초과: {result.error_rate * 100:.2f}% (SLA: < 5%)"
    )
    assert result.percentile(95) < 500, (
        f"p95 응답시간 초과: {result.percentile(95):.1f}ms (SLA: < 500ms)"
    )
    assert result.rps > 50, (
        f"RPS 미달: {result.rps:.1f} (SLA: > 50 RPS)"
    )


@pytest.mark.asyncio
async def test_load_order_api_small():
    """소규모 (10명) 빠른 검증 테스트."""
    result = await run_load_test(concurrency=10, requests_per_user=2)
    result.print_report()

    assert result.total_requests == 20
    assert result.error_rate <= 0.10  # 소규모에서는 10% 허용(경계 포함 — 동시부하 시 정확히 0.10 flaky 방지)
    assert len(result.latencies) == 20


@pytest.mark.asyncio
async def test_p50_latency():
    """p50 응답시간이 MAX_LATENCY_MS 이하인지 검증."""
    result = await run_load_test(concurrency=50, requests_per_user=2)
    p50 = result.percentile(50)
    print(f"\n  p50 응답시간: {p50:.1f}ms")
    assert p50 < MAX_LATENCY_MS, f"p50 응답시간 {p50:.1f}ms > {MAX_LATENCY_MS}ms"


@pytest.mark.asyncio
async def test_disclaimer_in_response(monkeypatch):
    """주문 응답에 disclaimer 필드가 포함되는지 검증.

    ★무작위 실패 제거 (2026-08-18)★
        `MockOrderAPIClient.post_order` 는 부하 시뮬레이션용으로 2%
        (`SIMULATED_ERROR_RATE`) 확률로 RuntimeError 를 던진다. 부하 테스트에는
        필요한 동작이지만, **이 테스트는 응답 계약(disclaimer 필드)을 검증**할 뿐
        에러 처리를 보는 게 아니다. 그대로 두면 게이트 50회에 1번꼴로 빨간불이
        뜨고, 그런 실패가 쌓이면 **진짜 실패를 무시하게 된다.**
        여기서만 에러 주입을 끈다(부하 테스트의 주입은 그대로 유지).
    """
    import sys

    # 이 모듈 객체를 직접 패치한다. 문자열 경로 + raising=False 로 하면
    # 임포트 경로가 어긋났을 때 **조용히 아무것도 안 하고** 무작위 실패가 남는다.
    mod = sys.modules[__name__]
    assert hasattr(mod, "SIMULATED_ERROR_RATE"), "패치 대상이 사라졌다 — 테스트 갱신 필요"
    monkeypatch.setattr(mod, "SIMULATED_ERROR_RATE", 0.0)
    client = MockOrderAPIClient(user_id=999)
    response = await client.post_order(
        stock_code="005930",
        price=70000,
        quantity=1,
        order_type="BUY",
    )
    assert "disclaimer" in response, "응답에 disclaimer 필드 누락"
    assert len(response["disclaimer"]) > 10, "disclaimer 내용이 너무 짧음"


# ────────────────────────────────────────────────────────────────────────────
# 직접 실행 (python tests/test_load.py)
# ────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import sys

    concurrency = int(sys.argv[1]) if len(sys.argv) > 1 else CONCURRENCY
    requests_per_user = int(sys.argv[2]) if len(sys.argv) > 2 else REQUESTS_PER_USER

    print(f"\n🚀 알파시스템 부하 테스트 시작")
    print(f"   동시 사용자: {concurrency}명 | 사용자당 요청: {requests_per_user}회 | 총: {concurrency * requests_per_user}회")

    result = asyncio.run(run_load_test(concurrency=concurrency, requests_per_user=requests_per_user))
    result.print_report()

    # 에러 샘플 출력
    if result.errors:
        print(f"\n  ⚠️  에러 샘플 (최대 5개):")
        for err in result.errors[:5]:
            print(f"     - {err}")

    sys.exit(0 if result.error_rate < 0.05 else 1)
