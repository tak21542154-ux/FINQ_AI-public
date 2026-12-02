"""S5 — KIS 에러코드(msg_cd) 명시 매칭 + 지수 백오프 재시도 테스트.

_send_order 재시도 정책(스프린트 S5):
- msg_cd == "EGW00201" (초당 거래건수 초과) → 코드 매칭으로 재시도 (텍스트 폴백 유지)
- 일반 거절(다른 msg_cd / rt_cd=1) → 즉시 실패, 재시도 0회
- httpx.RemoteProtocolError(disconnect) → 재전송 금지·식별실패(이중주문 방지)
- msg_cd == "EGW00121" (토큰 무효) → 토큰 재발급 후 재시도
- 백오프 = 지수 + jitter, 재시도 상한 3회(기존 구조 불변)

Mock HTTP 완전 격리 — 실제 KIS 호출 없음.
"""
import asyncio
import httpx
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.hantu_broker import (
    HantuBroker,
    KIS_RATE_LIMIT_CODES,
    KIS_TOKEN_ERROR_CODES,
)


def _resp(payload):
    r = MagicMock()
    r.status_code = 200
    r.json.return_value = payload
    return r


def _broker():
    b = HantuBroker(is_mock=True)
    b.token = "tok"
    b.app_key = "key"
    b.app_secret = "secret"
    b.account_no = "1234567801"
    return b


class _OrderRouter:
    """POST side_effect — URL 로 토큰/hashkey/주문 응답 분기 + 주문 응답 시퀀스.

    order_seq: 주문 경로 호출마다 순서대로 반환할 payload 리스트(또는 예외 인스턴스).
    마지막 항목은 이후 호출에도 반복 반환.
    """

    def __init__(self, order_seq):
        self.order_seq = list(order_seq)
        self.order_calls = 0
        self.token_calls = 0
        self.hashkey_calls = 0

    async def post(self, url, *args, **kwargs):
        # AsyncMock 의 side_effect 는 '코루틴 함수'만 await 한다 — 인스턴스의
        # async __call__ 은 iscoroutinefunction 판정에서 빠지므로 bound method 사용.
        if "/oauth2/tokenP" in url:
            self.token_calls += 1
            return _resp({"access_token": "reissued-tok", "expires_in": 86400})
        if "/uapi/hashkey" in url:
            self.hashkey_calls += 1
            return _resp({"HASH": "hashed-body"})
        idx = min(self.order_calls, len(self.order_seq) - 1)
        self.order_calls += 1
        item = self.order_seq[idx]
        if isinstance(item, Exception):
            raise item
        return _resp(item)


@pytest.fixture
def no_sleep(monkeypatch):
    """백오프 sleep 을 기록만 하고 건너뛰어 테스트를 빠르게."""
    delays = []

    async def _fake_sleep(seconds):
        delays.append(seconds)

    monkeypatch.setattr(asyncio, "sleep", _fake_sleep)
    return delays


ORDER_PATH = "/uapi/domestic-stock/v1/trading/order-cash"


class TestRateLimitCodeMatching:
    @pytest.mark.asyncio
    async def test_egw00201_code_retries_without_text(self, no_sleep):
        """msg_cd=EGW00201 이면 msg1 에 '초당 거래건수' 문구가 없어도 재시도 — 코드 매칭 증명."""
        b = _broker()
        router = _OrderRouter([
            {"rt_cd": "1", "msg_cd": "EGW00201", "msg1": "요청이 너무 많습니다"},
            {"rt_cd": "0", "output": {"ODNO": "HT100"}},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("rt_cd") == "0"
        assert router.order_calls == 2  # 1회 재시도 후 성공
        assert len(no_sleep) == 1  # 백오프 1회

    @pytest.mark.asyncio
    async def test_text_fallback_still_retries(self, no_sleep):
        """msg_cd 가 없어도 msg1 텍스트 '초당 거래건수' 폴백 매칭으로 재시도 유지."""
        b = _broker()
        router = _OrderRouter([
            {"rt_cd": "1", "msg1": "초당 거래건수를 초과하였습니다"},
            {"rt_cd": "0", "output": {"ODNO": "HT101"}},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("rt_cd") == "0"
        assert router.order_calls == 2

    @pytest.mark.asyncio
    async def test_rate_limit_exhausts_at_3_attempts(self, no_sleep):
        """계속 EGW00201 이면 상한 3회에서 멈추고 정직하게 실패 반환(§178)."""
        b = _broker()
        router = _OrderRouter([
            {"rt_cd": "1", "msg_cd": "EGW00201", "msg1": "초당 거래건수를 초과하였습니다"},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("rt_cd") == "1"
        assert router.order_calls == 3  # 기존 재시도 상한 불변
        assert len(no_sleep) == 2  # 마지막 시도 후에는 sleep 없음


class TestGenericRejectionNoRetry:
    @pytest.mark.asyncio
    async def test_other_msg_cd_fails_immediately(self, no_sleep):
        """일반 거절(다른 msg_cd) → 즉시 실패, 재시도 0회."""
        b = _broker()
        router = _OrderRouter([
            {"rt_cd": "1", "msg_cd": "APBK0919", "msg1": "잔고가 부족합니다"},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("rt_cd") == "1"
        assert router.order_calls == 1  # 재시도 없음
        assert no_sleep == []  # 백오프 없음

    @pytest.mark.asyncio
    async def test_buy_generic_rejection_returns_failure(self, no_sleep):
        """buy() 경유 — 일반 거절이 OrderResult.success=False 로 정직 반환."""
        b = _broker()
        b.token_expires_at = __import__("time").time() + 86400  # ensure_token 재발급 생략
        router = _OrderRouter([
            {"rt_cd": "1", "msg_cd": "APBK0919", "msg1": "잔고가 부족합니다"},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        result = await b.buy("005930", 10, 75000.0)
        assert result.success is False
        assert "잔고" in result.message
        assert router.order_calls == 1


class TestDisconnectNoRetry:
    """★ disconnect 는 재전송 금지 ★ — POST 후 응답 유실은 KIS 가 이미 접수했을 수
    있는 '결과 불명' 상태. KIS 는 브로커측 멱등키가 없어 재전송=신규주문(이중주문 위험).
    식별 가능한 실패(msg_cd=DISCONNECTED)로 즉시 반환하고 대사(S3)가 확정한다.
    (2026-07-09 어드버서리얼 리뷰 반영 — 맹목 재전송 제거.)
    """

    @pytest.mark.asyncio
    async def test_disconnect_returns_immediately_without_resend(self, no_sleep):
        """disconnect → 재전송 0회, msg_cd=DISCONNECTED 즉시 반환."""
        b = _broker()
        router = _OrderRouter([
            httpx.RemoteProtocolError("Server disconnected"),
            {"rt_cd": "0", "output": {"ODNO": "HT102"}},  # 재전송했다면 성공했을 응답
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("rt_cd") == "1"
        assert data.get("msg_cd") == "DISCONNECTED"
        assert router.order_calls == 1  # ★ 주문 POST 재전송 없음(이중주문 방지)
        assert no_sleep == []           # 백오프도 없음(즉시 반환)

    @pytest.mark.asyncio
    async def test_disconnect_message_flags_ambiguity(self, no_sleep):
        """실패 메시지가 '접수 여부 불명'을 명시(§178 — 단순 실패로 위장 금지)."""
        b = _broker()
        router = _OrderRouter([httpx.RemoteProtocolError("Server disconnected")])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("msg_cd") == "DISCONNECTED"
        assert "불명" in data.get("msg1", "")
        assert router.order_calls == 1


class TestTokenErrorRetry:
    @pytest.mark.asyncio
    async def test_egw00121_reissues_token_and_retries(self, no_sleep):
        """msg_cd=EGW00121(토큰 무효) → _issue_token 후 재시도."""
        b = _broker()
        router = _OrderRouter([
            {"rt_cd": "1", "msg_cd": "EGW00121", "msg1": "유효하지 않은 token 입니다"},
            {"rt_cd": "0", "output": {"ODNO": "HT103"}},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        data = await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert data.get("rt_cd") == "0"
        assert router.order_calls == 2
        assert router.token_calls == 1  # 재발급 1회
        assert b.token == "reissued-tok"


class TestBackoff:
    def test_exponential_with_jitter_bounds(self):
        """백오프 = 지수(0.5·2^n) + jitter(0~0.3), 상한 5초."""
        for _ in range(50):
            d0 = HantuBroker._retry_backoff(0)
            d1 = HantuBroker._retry_backoff(1)
            assert 0.5 <= d0 <= 0.8
            assert 1.0 <= d1 <= 1.3
            assert d1 > d0  # 지수 증가 (jitter 0.3 < 지수 간격 0.5)
        # 큰 attempt 에서도 상한 5초 + jitter 를 넘지 않음
        assert HantuBroker._retry_backoff(10) <= 5.3

    @pytest.mark.asyncio
    async def test_backoff_delays_increase(self, no_sleep):
        """실제 재시도 경로에서 기록된 지연이 지수적으로 증가."""
        b = _broker()
        router = _OrderRouter([
            {"rt_cd": "1", "msg_cd": "EGW00201", "msg1": "초당 거래건수를 초과하였습니다"},
        ])
        b.client = AsyncMock()
        b.client.post = AsyncMock(side_effect=router.post)
        await b._send_order(ORDER_PATH, "VTTC0802U", {"PDNO": "005930"})
        assert len(no_sleep) == 2
        assert 0.5 <= no_sleep[0] <= 0.8
        assert 1.0 <= no_sleep[1] <= 1.3


class TestCodeSets:
    def test_documented_codes_present(self):
        """스프린트 S5 명시 코드가 상수에 등록돼 있는지 (문서화 근거: 09 §5)."""
        assert "EGW00201" in KIS_RATE_LIMIT_CODES
        assert "EGW00121" in KIS_TOKEN_ERROR_CODES

    def test_is_rate_limited_prefers_code(self):
        assert HantuBroker._is_rate_limited({"msg_cd": "EGW00201", "msg1": "x"}) is True
        assert HantuBroker._is_rate_limited({"msg_cd": "APBK0919", "msg1": "x"}) is False
        assert HantuBroker._is_rate_limited({"msg1": "초당 거래건수 초과"}) is True

    def test_is_token_error(self):
        assert HantuBroker._is_token_error({"msg_cd": "EGW00121"}) is True
        assert HantuBroker._is_token_error({"msg_cd": "EGW00201"}) is False
        assert HantuBroker._is_token_error({}) is False
