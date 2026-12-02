"""lead_spam_guard — 홈페이지 신청서 IP 요청 제한이 **실제 신청 경로**에서 도는지.

★왜 이 테스트가 있나(BACKLOG P00)★ 같은 규칙이 홈페이지 PHP 에도 적혀 있지만 그쪽은
실제 신청 경로가 아니라 한 번도 실행된 적이 없다. 여기서 못박는 것은 「라우터에서
돈다」와 「진짜 고객을 잘못 막지 않는다」 두 가지다.
"""
import pytest
from fastapi import HTTPException

from app.services import lead_spam_guard as guard


class _FakeReq:
    def __init__(self, headers=None, host=None):
        self.headers = headers or {}
        self.client = type("C", (), {"host": host})() if host is not None else None


@pytest.fixture(autouse=True)
def _clean():
    guard.reset()
    yield
    guard.reset()


# ── IP 읽기 ────────────────────────────────────────────────────────────────

def test_프록시_뒤에서는_XFF_맨왼쪽을_고객_주소로_읽는다():
    # 프록시 주소(`client.host`)만 보면 모든 고객이 한 IP 로 뭉쳐 서로의 몫을 먹는다.
    req = _FakeReq({"x-forwarded-for": "203.0.113.7, 10.0.0.1"}, host="10.0.0.1")
    assert guard.client_ip(req) == "203.0.113.7"


def test_XFF_가_없으면_X_Real_IP_그다음_클라이언트_주소():
    assert guard.client_ip(_FakeReq({"x-real-ip": "198.51.100.9"})) == "198.51.100.9"
    assert guard.client_ip(_FakeReq({}, host="192.0.2.5")) == "192.0.2.5"


def test_아무것도_못_읽으면_빈_문자열():
    assert guard.client_ip(_FakeReq({})) == ""


# ── 계수 규칙 ──────────────────────────────────────────────────────────────

def test_PHP_원본과_같은_임계값이다():
    # 두 곳이 다른 답을 내면 어느 쪽이 진짜 규칙인지 아무도 모르게 된다.
    assert (guard.MAX_REQUESTS, guard.WINDOW_SEC) == (3, 300)


def test_창_안에서_상한까지는_통과하고_그_다음부터_막힌다():
    ip = "203.0.113.10"
    for _ in range(guard.MAX_REQUESTS):
        assert guard.check_and_record(guard.BUCKET_TRIAL, ip) is None
    retry = guard.check_and_record(guard.BUCKET_TRIAL, ip)
    assert retry is not None and 0 < retry <= guard.WINDOW_SEC + 1


def test_막힌_요청은_창을_뒤로_밀지_않는다():
    """한 번 막힌 사람이 계속 두드린다고 대기 시간이 늘어나면 영영 못 낸다."""
    ip = "203.0.113.11"
    for _ in range(guard.MAX_REQUESTS):
        guard.check_and_record(guard.BUCKET_TRIAL, ip)
    first = guard.check_and_record(guard.BUCKET_TRIAL, ip)
    for _ in range(5):
        again = guard.check_and_record(guard.BUCKET_TRIAL, ip)
    assert again <= first


def test_신청서마다_따로_센다():
    """상담을 냈다는 이유로 무료체험 신청이 막히면 안 된다."""
    ip = "203.0.113.12"
    for _ in range(guard.MAX_REQUESTS):
        guard.check_and_record(guard.BUCKET_CONSULT, ip)
    assert guard.check_and_record(guard.BUCKET_CONSULT, ip) is not None
    assert guard.check_and_record(guard.BUCKET_TRIAL, ip) is None


def test_다른_IP_는_서로의_몫을_먹지_않는다():
    for _ in range(guard.MAX_REQUESTS):
        guard.check_and_record(guard.BUCKET_TRIAL, "203.0.113.13")
    assert guard.check_and_record(guard.BUCKET_TRIAL, "203.0.113.14") is None


def test_IP_를_못_읽으면_막지_않는다():
    """못 읽었다는 이유로 진짜 고객의 신청을 거절하면 서버가 받아 줬을 것을 버린다."""
    for _ in range(guard.MAX_REQUESTS * 3):
        assert guard.check_and_record(guard.BUCKET_TRIAL, "") is None


def test_창이_지나면_다시_낼_수_있다(monkeypatch):
    ip = "203.0.113.15"
    t = [1000.0]
    monkeypatch.setattr(guard.time, "monotonic", lambda: t[0])
    for _ in range(guard.MAX_REQUESTS):
        guard.check_and_record(guard.BUCKET_TRIAL, ip)
    assert guard.check_and_record(guard.BUCKET_TRIAL, ip) is not None
    t[0] += guard.WINDOW_SEC + 1
    assert guard.check_and_record(guard.BUCKET_TRIAL, ip) is None


# ── 라우터가 쓰는 갈래 ──────────────────────────────────────────────────────

def test_enforce_는_막힐_때_429_와_Retry_After_를_준다():
    req = _FakeReq({"x-forwarded-for": "203.0.113.16"})
    for _ in range(guard.MAX_REQUESTS):
        guard.enforce(guard.BUCKET_TRIAL, req)
    with pytest.raises(HTTPException) as e:
        guard.enforce(guard.BUCKET_TRIAL, req)
    assert e.value.status_code == 429
    assert "Retry-After" in e.value.headers
    # 무엇에 걸렸는지 숨기지 않는다 — 다시 시도할 시점을 고객이 판단할 수 있어야 한다.
    assert "인터넷 연결" in e.value.detail


# ── 실제 라우터에서 도는가 (이 항목의 핵심) ──────────────────────────────────

def test_상담_신청은_같은_IP_로_네_번째부터_429_다():
    """★PHP 가 못 한 일을 **실제 신청 경로**가 하는지 본다★

    홈페이지 PHP 의 같은 규칙은 그 파일에 POST 가 도달하지 않아 한 번도 돌지 않았다.
    여기서 확인하는 것은 「브라우저가 실제로 두드리는 그 주소」가 막는가이다.
    """
    from unittest.mock import patch

    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)
    body = {"name": "홍길동", "phone": "010-1234-5678", "message": "상담을 신청합니다. 연락 주세요."}
    headers = {"X-Forwarded-For": "203.0.113.77"}

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        for _ in range(guard.MAX_REQUESTS):
            assert client.post("/api/v1/consult/submit", json=body, headers=headers).status_code == 200
        blocked = client.post("/api/v1/consult/submit", json=body, headers=headers)
        assert blocked.status_code == 429
        assert blocked.headers.get("Retry-After")

        # ★다른 고객까지 같이 막히지 않는다★ 프록시 뒤에서 IP 를 잘못 읽으면
        #   한 사람이 전체를 잠그게 된다 — 그 함정을 못박는다.
        other = client.post(
            "/api/v1/consult/submit", json=body, headers={"X-Forwarded-For": "203.0.113.78"}
        )
        assert other.status_code == 200


def test_무료체험_신청도_같은_규칙에_걸린다():
    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)
    headers = {"X-Forwarded-For": "203.0.113.79"}
    # 이미 상한까지 쓴 상태로 만든다 — 계정을 만들지 않고도 라우터가 막는지 본다.
    for _ in range(guard.MAX_REQUESTS):
        guard.check_and_record(guard.BUCKET_TRIAL, "203.0.113.79")

    resp = client.post(
        "/api/v1/trial/register",
        json={
            "full_name": "테스트",
            "investment_amount": "1000만원",
            "phone": "010-0000-0000",
            "broker": "키움증권",
        },
        headers=headers,
    )
    assert resp.status_code == 429
