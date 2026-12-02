"""제출 시각 — 홈페이지 두 신청서의 «폼을 연 지 너무 빨리 냈는가» 를 서버가 본다.

★왜 있나 — BACKLOG P00 「trial.php·consult.php 맨 위 PHP POST 핸들러 전체가
죽은 코드다」의 남은 조각 ④(2026-10-18)★

`trial.php:82` · `consult.php:49` 의 "폼을 연 지 3초 안 제출은 막는다"
(`_form_loaded`) 는 실제 신청이 그 PHP 파일에 도달하지 않아 한 번도 돌지
않았다. 판정을 실제 경로(`POST /api/v1/trial/register` ·
`POST /api/v1/consult/submit`)로 옮겼다.

여기서 못박는 것은 **두 방향**이다.
  · 걸러야 할 것을 거르는가(너무 빠른 제출 → 400)
  · ★막지 말아야 할 것을 막지 않는가★ — 칸을 안 보내는 옛 페이지·데스크톱·폰,
    `0`, 충분히 지난 값. 이쪽이 더 중요하다(§178).
"""
import pytest
from fastapi import HTTPException

from app.services import lead_spam_guard as guard


# ── 순수 판정 ────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("value", [None, 0, "0", "", "   "])
def test_값이_없거나_0이면_너무_빠르다고_보지_않는다(value):
    assert guard.submitted_too_fast(value) is False


def test_방금_연_폼은_너무_빠르다():
    import time

    assert guard.submitted_too_fast(int(time.time())) is True


def test_2초_안이면_너무_빠르다():
    import time

    assert guard.submitted_too_fast(int(time.time()) - 1) is True


def test_2초가_지나면_막지_않는다():
    import time

    assert guard.submitted_too_fast(int(time.time()) - 5) is False


def test_문자열_숫자도_같은_기준으로_본다():
    import time

    assert guard.submitted_too_fast(str(int(time.time()))) is True
    assert guard.submitted_too_fast(str(int(time.time()) - 5)) is False


def test_숫자로_못_읽는_값은_막지_않는다():
    """★모르는 값을 봇으로 단정하지 않는다(§178)★"""
    assert guard.submitted_too_fast("not-a-number") is False
    assert guard.submitted_too_fast([]) is False
    assert guard.submitted_too_fast({}) is False


# ── enforce ──────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("value", [None, 0, "0", ""])
def test_enforce_는_값이_없으면_아무것도_안_한다(value):
    assert guard.enforce_submit_timing(value) is None


def test_enforce_는_너무_빠르면_400을_던진다():
    import time

    with pytest.raises(HTTPException) as e:
        guard.enforce_submit_timing(int(time.time()))
    assert e.value.status_code == 400
    assert "잠시 후 다시 시도" in e.value.detail


def test_접수됐다고_위장하지_않는다():
    """§178 — 막았으면 «막았다» 고 한다."""
    import time

    with pytest.raises(HTTPException) as e:
        guard.enforce_submit_timing(int(time.time()))
    assert "완료" not in e.value.detail
    assert "접수되었" not in e.value.detail


# ── 실제 경로 두 곳에 실제로 걸려 있는가 ─────────────────────────────────────
def test_두_라우터가_모두_제출_시각을_본다():
    """★한쪽만 고치고 끝내지 않는다★ BACKLOG 가 같은 병의 전례(161·162회차)를
    적어 두었다 — 전화번호 포맷 버그가 두 파일에 있었는데 한쪽만 고쳐졌다."""
    import inspect
    import re

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes

    call = re.compile(r"lead_spam_guard\.enforce_submit_timing\(\s*req\.form_loaded\b")
    for mod in (trial_routes, consult_routes):
        src = inspect.getsource(mod)
        assert call.search(src), mod.__name__


def test_두_라우터가_각자_제_버킷으로_센다():
    import inspect
    import re

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes

    for mod, want, other in (
        (trial_routes, "BUCKET_TRIAL", "BUCKET_CONSULT"),
        (consult_routes, "BUCKET_CONSULT", "BUCKET_TRIAL"),
    ):
        src = inspect.getsource(mod)
        assert re.search(
            r"enforce_submit_timing\(\s*req\.form_loaded\s*,\s*lead_spam_guard\." + want, src
        ), mod.__name__


def test_허니팟_뒤_요청제한_앞에_본다():
    """★순서가 PHP 원본과 같다★ honeypot(1) → form_loaded(2) → rate_limit(3) →
    phone(4). 순서가 바뀌면 걸린 사람이 두 번 막히거나(허니팟보다 먼저면 자동완성
    오탐이 한도까지 깎는다) 사유가 뒤바뀐다."""
    import inspect

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes

    for mod in (trial_routes, consult_routes):
        src = inspect.getsource(mod)
        hp = src.index("enforce_honeypot(")
        timing = src.index("enforce_submit_timing(")
        rate = src.index("lead_spam_guard.enforce(")
        phone = src.index("enforce_phone(")
        assert hp < timing < rate < phone, mod.__name__


def test_두_요청_모델이_제출_시각_칸을_선택값으로_받는다():
    """★안 보내도 동작이 한 줄도 안 달라진다★ 기본값이 None 이어야 구버전
    홈페이지·데스크톱·폰·웹 트레이딩의 신청이 막히지 않는다."""
    from app.api.routes.consult import ConsultRequest
    from app.api.routes.trial import TrialRegisterRequest

    t = TrialRegisterRequest(
        full_name="홍길동", investment_amount="3000",
        phone="010-1234-5678", broker="kiwoom",
    )
    assert t.form_loaded is None
    c = ConsultRequest(name="홍길동", phone="010-1234-5678", message="문의드립니다 감사합니다")
    assert c.form_loaded is None


# ── 실제 라우트로 눌러 본다 ───────────────────────────────────────────────────
@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from main import app

    guard.reset()  # 요청 제한은 프로세스 전역 상태다 — 회차마다 되돌린다
    yield TestClient(app)
    guard.reset()


def _consult_body(**over):
    body = {
        "name": "홍길동",
        "phone": "010-1234-5678",
        "message": "알파시스템 체험판 문의드립니다.",
    }
    body.update(over)
    return body


def test_상담_제출이_너무_빠르면_400으로_거절한다(client):
    import time

    resp = client.post("/api/v1/consult/submit", json=_consult_body(form_loaded=int(time.time())))
    assert resp.status_code == 400
    assert "잠시 후 다시 시도" in resp.json()["detail"]


def test_상담_제출_시각_칸을_안_보내면_평소대로_접수된다(client):
    """★가장 중요한 방향★ 이 칸은 홈페이지에만 있다. 없다고 막으면 안 된다."""
    from unittest.mock import patch

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body())
    assert resp.status_code == 200, resp.text


def test_상담_충분히_지난_제출은_평소대로_접수된다(client):
    import time
    from unittest.mock import patch

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post(
            "/api/v1/consult/submit",
            json=_consult_body(form_loaded=int(time.time()) - 10),
        )
    assert resp.status_code == 200, resp.text


def test_너무_빠른_시도는_5분치_신청_한도를_잡아먹지_않는다(client):
    """★잘못 걸린 시도를 두 번 막지 않는다★ 그래서 제출 시각을 요청 제한보다
    **먼저** 본다."""
    import time
    from unittest.mock import patch

    for _ in range(5):
        assert client.post(
            "/api/v1/consult/submit", json=_consult_body(form_loaded=int(time.time()))
        ).status_code == 400

    # 한도(3건/5분)가 그대로 남아 있어야 한다.
    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body())
    assert resp.status_code == 200, resp.text


def test_무료체험_제출이_너무_빠르면_계정을_만들기_전에_거절한다(client):
    import time

    resp = client.post("/api/v1/trial/register", json={
        "full_name": "홍길동",
        "investment_amount": "3000",
        "phone": "010-9999-0002",
        "broker": "kiwoom",
        "form_loaded": int(time.time()),
    })
    assert resp.status_code == 400
    assert "잠시 후 다시 시도" in resp.json()["detail"]
