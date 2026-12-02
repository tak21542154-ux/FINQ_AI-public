"""신청서 방어가 **걸린 건수를 실제로 세는지** 못질한다.

── 왜 ──────────────────────────────────────────────────────────────────────
방어 셋(횟수 제한·허니팟·전화번호 형식)은 걸리면 조용히 4xx 를 던지고 끝났다.
그 수를 아무 데도 안 남기니 두 가지를 알 수 없었다(BACKLOG 조각 ②″):
  ⑴ 임계(3건/5분)가 맞는지 — 0건이면 느슨한 건지 아무도 안 오는 건지 모른다.
  ⑵ **진짜 고객이 잘못 걸리고 있는지** — 허니팟은 비밀번호 관리자가 채우는 일이
     드물게 있고, 그때 막히는 것은 사람이다. 그 사람은 다시 오지 않는다.

★「봇 N건 차단」이라고 부르지 않는다(§178)★ 아는 것은 「이 규칙에 걸렸다」뿐이다.
"""
import time

import pytest
from fastapi import HTTPException

from app.services import lead_spam_guard as g


class _Req:
    """`client_ip` 가 읽는 모양만 흉내 낸다."""

    def __init__(self, ip: str = "1.2.3.4"):
        self.headers = {"X-Forwarded-For": ip}
        self.client = type("C", (), {"host": ip})()


@pytest.fixture(autouse=True)
def _clean():
    g.reset()
    yield
    g.reset()


# ── 세는가 ──────────────────────────────────────────────────────────────────
def test_처음에는_아무것도_안_걸려_있다():
    assert g.blocked_counts()["counts"] == {}


def test_횟수제한에_걸리면_센다():
    req = _Req()
    for _ in range(g.MAX_REQUESTS):
        g.enforce(g.BUCKET_TRIAL, req)          # 여기까지는 통과
    with pytest.raises(HTTPException) as e:
        g.enforce(g.BUCKET_TRIAL, req)          # 한 번 더 → 막힌다
    assert e.value.status_code == 429
    assert g.blocked_counts()["counts"][f"{g.BUCKET_TRIAL}:{g.REASON_RATE}"] == 1


def test_허니팟에_걸리면_센다():
    with pytest.raises(HTTPException) as e:
        g.enforce_honeypot("http://spam.example", g.BUCKET_CONSULT)
    assert e.value.status_code == 400
    assert g.blocked_counts()["counts"][f"{g.BUCKET_CONSULT}:{g.REASON_HONEYPOT}"] == 1


def test_전화번호_형식에_걸리면_센다():
    with pytest.raises(HTTPException) as e:
        g.enforce_phone("02-123-4567", g.BUCKET_TRIAL)
    assert e.value.status_code == 422
    assert g.blocked_counts()["counts"][f"{g.BUCKET_TRIAL}:{g.REASON_PHONE}"] == 1


def test_신청서별로_따로_센다():
    """★상담에서 걸린 것이 무료체험 수에 섞이면 임계 판단을 그르친다★"""
    g.enforce_honeypot("x", g.BUCKET_TRIAL) if False else None
    with pytest.raises(HTTPException):
        g.enforce_honeypot("x", g.BUCKET_TRIAL)
    with pytest.raises(HTTPException):
        g.enforce_honeypot("y", g.BUCKET_CONSULT)
    c = g.blocked_counts()["counts"]
    assert c[f"{g.BUCKET_TRIAL}:{g.REASON_HONEYPOT}"] == 1
    assert c[f"{g.BUCKET_CONSULT}:{g.REASON_HONEYPOT}"] == 1


def test_규칙별로_따로_센다():
    """어느 규칙이 사람을 막고 있는지 가리려면 섞이면 안 된다."""
    with pytest.raises(HTTPException):
        g.enforce_honeypot("x", g.BUCKET_TRIAL)
    with pytest.raises(HTTPException):
        g.enforce_phone("02-1", g.BUCKET_TRIAL)
    c = g.blocked_counts()["counts"]
    assert set(c) == {
        f"{g.BUCKET_TRIAL}:{g.REASON_HONEYPOT}",
        f"{g.BUCKET_TRIAL}:{g.REASON_PHONE}",
    }


def test_여러_번_걸리면_누적된다():
    for _ in range(3):
        with pytest.raises(HTTPException):
            g.enforce_honeypot("x", g.BUCKET_TRIAL)
    assert g.blocked_counts()["counts"][f"{g.BUCKET_TRIAL}:{g.REASON_HONEYPOT}"] == 3


# ── ★통과한 것은 세지 않는다★ 여기가 더 중요하다 ────────────────────────────
def test_정상_신청은_한_건도_안_센다():
    req = _Req()
    g.enforce(g.BUCKET_TRIAL, req)                 # 창 안 첫 건 — 통과
    g.enforce_honeypot("", g.BUCKET_TRIAL)         # 빈 히든칸 — 통과
    g.enforce_honeypot(None, g.BUCKET_TRIAL)       # 칸 자체가 없음 — 통과
    assert g.enforce_phone("010-1234-5678", g.BUCKET_TRIAL) == "010-1234-5678"
    assert g.blocked_counts()["counts"] == {}


# ── §178 — 「0건」과 「아직 안 쟀다」를 구별할 수 있게 ────────────────────────
def test_언제부터_센_것인지_함께_준다():
    r = g.blocked_counts()
    assert isinstance(r["since"], float)
    assert r["since"] <= time.time()


def test_프로세스_메모리라는_한계를_말한다():
    note = g.blocked_counts()["note"]
    assert "프로세스 메모리" in note
    assert "재시작" in note


def test_봇이라고_단정하지_않는다():
    """★아는 것은 「걸렸다」 뿐이다★"""
    note = g.blocked_counts()["note"]
    assert "봇이었다" in note and "아니다" in note
    for key in (g.REASON_RATE, g.REASON_HONEYPOT, g.REASON_PHONE):
        assert "bot" not in key.lower()


def test_마지막으로_걸린_시각도_준다():
    with pytest.raises(HTTPException):
        g.enforce_honeypot("x", g.BUCKET_TRIAL)
    last = g.blocked_counts()["last_at"]
    assert last[f"{g.BUCKET_TRIAL}:{g.REASON_HONEYPOT}"] <= time.time()


def test_reset_은_셈도_비운다():
    with pytest.raises(HTTPException):
        g.enforce_honeypot("x", g.BUCKET_TRIAL)
    g.reset()
    assert g.blocked_counts()["counts"] == {}


# ── 바꾸지 «않은» 것 ────────────────────────────────────────────────────────
def test_임계값은_그대로다():
    """PHP 원본과 같은 한 벌 — 세기 시작했다고 규칙을 건드리지 않았다."""
    assert g.MAX_REQUESTS == 3
    assert g.WINDOW_SEC == 300


def test_bucket_을_안_넘겨도_종전처럼_동작한다():
    """옛 호출부(인자 하나)가 조용히 깨지지 않는다."""
    with pytest.raises(HTTPException):
        g.enforce_honeypot("x")
    assert g.blocked_counts()["counts"]["unknown:honeypot"] == 1
    assert g.enforce_phone("010-1111-2222") == "010-1111-2222"
