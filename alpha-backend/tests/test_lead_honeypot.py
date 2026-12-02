"""허니팟 — 홈페이지 두 신청서의 «사람은 볼 수 없는 칸» 을 서버가 본다.

★왜 있나 — BACKLOG P00 「trial.php·consult.php 맨 위 PHP POST 핸들러 전체가
죽은 코드다」의 남은 조각 ②(2026-09-11)★

`trial.php:71` · `consult.php:42` 의 `if (!empty($_POST['website_url']))` 는 실제
신청이 그 PHP 파일에 도달하지 않아 한 번도 돌지 않았다. 판정을 실제 경로
(`POST /api/v1/trial/register` · `POST /api/v1/consult/submit`)로 옮겼다.

여기서 못박는 것은 **두 방향**이다.
  · 걸러야 할 것을 거르는가(값이 찬 칸 → 400)
  · ★막지 말아야 할 것을 막지 않는가★ — 칸을 안 보내는 옛 페이지·데스크톱·폰,
    빈 문자열, 공백뿐인 값. 이쪽이 더 중요하다. 잘못 막으면 **진짜 신청**이
    사라진다(§178).
"""
import pytest
from fastapi import HTTPException

from app.services import lead_spam_guard as guard


# ── 순수 판정 ────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("value", [None, "", "   ", "\t\n "])
def test_빈_값은_봇이_아니다(value):
    """★칸을 안 보내면 통과다★ 옛 페이지·데스크톱·폰에는 이 칸이 아예 없다."""
    assert guard.honeypot_filled(value) is False


@pytest.mark.parametrize("value", ["http://spam.example", "x", " a ", "0"])
def test_값이_차_있으면_봇이다(value):
    # "0" 도 값이다 — PHP `empty()` 는 "0" 을 빈 것으로 보지만, 사람이 볼 수 없는
    # 칸에 "0" 이 들어오는 것은 사람이 아니라는 뜻이다. 판정 기준은 «공백 제거 후
    # 한 글자라도 있는가» 하나뿐이다.
    assert guard.honeypot_filled(value) is True


def test_문자열이_아닌_값도_같은_기준으로_본다():
    assert guard.honeypot_filled(0) is False
    assert guard.honeypot_filled([]) is False
    assert guard.honeypot_filled(1) is True


# ── enforce ──────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("value", [None, "", "   "])
def test_enforce_는_빈_값에_아무것도_안_한다(value):
    assert guard.enforce_honeypot(value) is None


def test_enforce_는_찬_값에_400_을_던진다():
    with pytest.raises(HTTPException) as e:
        guard.enforce_honeypot("http://spam.example")
    assert e.value.status_code == 400


def test_막힌_사람에게_빠져나갈_길을_준다():
    """★영어 'Bot detected.' 로 끝내지 않는다★ 자동완성이 히든 칸을 채워 막히는
    것은 **진짜 고객**일 수 있다. 무엇에 걸렸는지와 다음 걸음이 문구에 있어야 한다."""
    with pytest.raises(HTTPException) as e:
        guard.enforce_honeypot("x")
    detail = e.value.detail
    assert "접수하지 않았습니다" in detail
    assert "1833-2018" not in detail      # 대표번호는 적지 않는다(2026-10-18)
    assert "다시 시도" in detail


def test_접수됐다고_위장하지_않는다():
    """§178 — 막았으면 «막았다» 고 한다. 200 으로 조용히 버리지 않는다."""
    with pytest.raises(HTTPException) as e:
        guard.enforce_honeypot("x")
    assert e.value.status_code == 400
    assert "완료" not in e.value.detail
    assert "접수되었" not in e.value.detail


# ── 실제 경로 두 곳에 실제로 걸려 있는가 ─────────────────────────────────────
def test_두_라우터가_모두_허니팟을_본다():
    """★한쪽만 고치고 끝내지 않는다★ BACKLOG 가 같은 병의 전례(161·162회차)를
    적어 두었다 — 전화번호 포맷 버그가 두 파일에 있었는데 한쪽만 고쳐졌다.

    ★글자 그대로 대조하지 않는다★ 처음에는 호출문 한 줄을 통째로 비교했는데,
    나중에 `bucket` 인자가 붙자 **동작은 멀쩡한데 시험만 깨졌다**(2026-09-17).
    재려는 것은 「그 함수를 그 칸에 대고 부르는가」다 — 인자가 늘어난 것은 그 뜻을
    어긴 게 아니다. 그래서 «부르는 대상과 칸» 만 본다.
    """
    import inspect
    import re

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes

    call = re.compile(r"lead_spam_guard\.enforce_honeypot\(\s*req\.website_url\b")
    for mod in (trial_routes, consult_routes):
        src = inspect.getsource(mod)
        assert call.search(src), mod.__name__


def test_두_라우터가_각자_제_버킷으로_센다():
    """★섞이면 「임계가 맞나」를 판단할 수 없다★ 상담에서 걸린 것이 무료체험 수에
    들어가면 어느 폼이 사람을 막고 있는지 못 가린다. 복사·붙여넣기로 한쪽 버킷이
    양쪽에 들어가는 일이 잦은 자리라 여기서 못질한다."""
    import inspect
    import re

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes
    from app.services import lead_spam_guard as g

    assert g.BUCKET_TRIAL != g.BUCKET_CONSULT

    for mod, want, other in (
        (trial_routes, "BUCKET_TRIAL", "BUCKET_CONSULT"),
        (consult_routes, "BUCKET_CONSULT", "BUCKET_TRIAL"),
    ):
        src = inspect.getsource(mod)
        assert re.search(
            r"enforce_honeypot\(\s*req\.website_url\s*,\s*lead_spam_guard\." + want, src
        ), mod.__name__
        assert f"lead_spam_guard.{other}" not in src, f"{mod.__name__} 에 남의 버킷이 섞였다"


def test_두_요청_모델이_허니팟_칸을_선택값으로_받는다():
    """★안 보내도 동작이 한 줄도 안 달라진다★ 기본값이 None 이어야 구버전
    홈페이지·데스크톱·폰의 신청이 422 로 막히지 않는다."""
    from app.api.routes.consult import ConsultRequest
    from app.api.routes.trial import TrialRegisterRequest

    t = TrialRegisterRequest(
        full_name="홍길동", investment_amount="3000",
        phone="010-1234-5678", broker="kiwoom",
    )
    assert t.website_url is None
    c = ConsultRequest(name="홍길동", phone="010-1234-5678", message="문의드립니다 감사합니다")
    assert c.website_url is None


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


def test_상담_허니팟이_차_있으면_400_으로_거절한다(client):
    resp = client.post("/api/v1/consult/submit", json=_consult_body(website_url="http://spam.example"))
    assert resp.status_code == 400
    assert "1833-2018" not in resp.json()["detail"]  # 대표번호는 적지 않는다


def test_상담_허니팟_칸을_안_보내면_평소대로_접수된다(client):
    """★가장 중요한 방향★ 이 칸은 홈페이지에만 있다. 없다고 막으면 안 된다."""
    from unittest.mock import patch

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body())
    assert resp.status_code == 200, resp.text


def test_상담_허니팟이_빈_문자열이어도_접수된다(client):
    from unittest.mock import patch

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body(website_url="   "))
    assert resp.status_code == 200, resp.text


def test_허니팟에_걸린_시도는_5분치_신청_한도를_잡아먹지_않는다(client):
    """★잘못 걸린 진짜 고객을 두 번 막지 않는다★ 자동완성이 히든 칸을 채우면
    400 이 난다. 그 시도가 요청 제한(3건/5분)까지 소비하면, 자동완성을 끄고 다시
    온 사람이 이번엔 429 로 막힌다 — 그래서 허니팟을 요청 제한보다 **먼저** 본다."""
    from unittest.mock import patch

    for _ in range(5):
        assert client.post(
            "/api/v1/consult/submit", json=_consult_body(website_url="x")
        ).status_code == 400

    # 한도(3건/5분)가 그대로 남아 있어야 한다.
    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body())
    assert resp.status_code == 200, resp.text


def test_무료체험_허니팟이_차_있으면_계정을_만들기_전에_거절한다(client):
    resp = client.post("/api/v1/trial/register", json={
        "full_name": "홍길동",
        "investment_amount": "3000",
        "phone": "010-9999-0001",
        "broker": "kiwoom",
        "website_url": "http://spam.example",
    })
    assert resp.status_code == 400
    assert "접수하지 않았습니다" in resp.json()["detail"]
