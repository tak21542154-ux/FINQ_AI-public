"""전화번호 형식 — 상담원이 «전화를 걸 수 있는» 번호만 접수한다.

★왜 있나 — BACKLOG P00 「trial.php·consult.php 맨 위 PHP POST 핸들러 전체가
죽은 코드다」의 남은 조각 ③(2026-09-11)★

`trial.php:96` · `consult.php:54` · `doc/experience.php:73` 의
`preg_match('/^010-\\d{4}-\\d{4}$/')` 는 실제 신청이 그 PHP 파일에 도달하지 않아
한 번도 돌지 않았다(조각 ①·② 와 같은 원인). 판정을 실제 경로
(`POST /api/v1/trial/register` · `POST /api/v1/consult/submit`)로 옮겼다.

여기서 못박는 것은 **두 방향**이다.
  · 걸러야 할 것을 거르는가(형식이 아닌 번호 → 422, 그리고 ★계정이 안 생긴다★)
  · ★막지 말아야 할 것을 막지 않는가★ — 화면을 거쳐 오는 정상 신청, 앞뒤 공백이
    붙은 값. 잘못 막으면 **진짜 신청**이 사라진다(§178).
"""
import pytest
from fastapi import HTTPException

from app.services import lead_spam_guard as guard


# ── 순수 판정 ────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("value", [
    "010-1234-5678",
    "010-0000-0000",
    "010-9999-8888",
    "  010-1234-5678  ",   # 앞뒤 공백은 털어 낸다
])
def test_걸_수_있는_번호는_통과한다(value):
    assert guard.phone_ok(value) is True


@pytest.mark.parametrize("value", [
    "01012345678",        # 하이픈 없음 — 화면이 넣어 주지만 API 직타는 안 넣는다
    "010-123-5678",       # 자릿수 부족
    "010-12345-678",
    "011-1234-5678",      # 010 이 아닌 옛 이동전화
    "02-123-4567",        # 사무실 번호 — `alpha-trial.js` 의 느슨한 검사는 통과시킨다
    "+82-10-1234-5678",
    "010-1234-5678 내선100",
    "전화주세요",
    "",
    "   ",
])
def test_걸_수_없는_번호는_막는다(value):
    assert guard.phone_ok(value) is False


def test_문자열이_아니면_막는다():
    """★허니팟과 반대다 — 여기서는 «없으면 없는 것» 이 아니다★ 전화번호는 두
    신청서 모두 필수 칸이고, 비어 있으면 접수해도 연락할 방법이 없다."""
    assert guard.phone_ok(None) is False
    assert guard.phone_ok(1012345678) is False


def test_숫자를_지어내지_않는다():
    """★빠진 자리를 채우거나 고쳐서 통과시키지 않는다★ 자동 보정은 «상담원이
    엉뚱한 사람에게 전화하는» 쪽으로 조용히 틀어진다(§178)."""
    assert guard.phone_ok("010-123-5678") is False       # 8자리로 늘리지 않는다
    assert guard.phone_ok("01012345678") is False        # 하이픈을 넣어 주지 않는다


# ── enforce ──────────────────────────────────────────────────────────────────
def test_enforce_는_공백을_턴_한_벌을_돌려준다():
    """★저장·중복확인·알림이 같은 문자열을 봐야 한다★ 무료체험의 중복 확인은
    `TrialRegistration.phone` 을 글자 그대로 견주므로, 저장되는 값이 그때그때
    다르면 같은 사람의 두 번째 신청을 못 잡는다."""
    assert guard.enforce_phone("  010-1234-5678 ") == "010-1234-5678"
    assert guard.enforce_phone("010-1234-5678") == "010-1234-5678"


def test_enforce_는_형식이_아니면_422_를_던진다():
    with pytest.raises(HTTPException) as e:
        guard.enforce_phone("01012345678")
    assert e.value.status_code == 422


def test_막힌_사람에게_빠져나갈_길을_준다():
    """★PHP 원본은 형식만 알려 주고 끝났다★ 휴대폰이 아닌 번호로 상담을 원하는
    분이 여기서 막히면 신청할 길이 없어진다 — 다음 걸음을 함께 적는다."""
    with pytest.raises(HTTPException) as e:
        guard.enforce_phone("02-123-4567")
    detail = e.value.detail
    assert "010-1234-5678" in detail      # 무엇이 맞는 형식인지 보여 준다
    assert "고객센터로 문의" in detail    # 대표번호는 적지 않는다(2026-10-18)


def test_접수됐다고_위장하지_않는다():
    """§178 — 막았으면 «막았다» 고 한다. 200 으로 조용히 버리지 않는다."""
    with pytest.raises(HTTPException) as e:
        guard.enforce_phone("전화주세요")
    assert e.value.status_code == 422
    assert "접수되었" not in e.value.detail
    assert "완료" not in e.value.detail


# ── 실제 경로 두 곳에 실제로 걸려 있는가 ─────────────────────────────────────
def test_두_라우터가_모두_같은_한_벌을_쓴다():
    """★한쪽만 고치고 끝내지 않는다★ BACKLOG 가 같은 병의 전례(161·162회차)를
    적어 두었다 — 전화번호 포맷 버그가 두 파일에 있었는데 한쪽만 고쳐졌다.

    ★글자 그대로 대조하지 않는다★ 처음에는 호출문 한 줄을 통째로 비교했는데,
    나중에 `bucket` 인자가 붙자 **동작은 멀쩡한데 시험만 깨졌다**(2026-09-17).
    재려는 것은 셋이다 — ⑴ 공용 한 벌을 부르는가 ⑵ `req.phone` 을 대고 부르는가
    ⑶ **돌려받은 값을 `phone` 에 받는가**(공백을 턴 값을 안 쓰면 저장에 공백이 샌다).
    """
    import inspect
    import re

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes

    call = re.compile(r"phone\s*=\s*lead_spam_guard\.enforce_phone\(\s*req\.phone\b")
    for mod in (trial_routes, consult_routes):
        src = inspect.getsource(mod)
        assert call.search(src), mod.__name__


def test_전화번호도_각자_제_버킷으로_센다():
    """허니팟과 같은 이유 — 걸린 수가 폼끼리 섞이면 임계 판단을 그르친다."""
    import inspect
    import re

    from app.api.routes import consult as consult_routes
    from app.api.routes import trial as trial_routes

    for mod, want in ((trial_routes, "BUCKET_TRIAL"), (consult_routes, "BUCKET_CONSULT")):
        src = inspect.getsource(mod)
        assert re.search(
            r"enforce_phone\(\s*req\.phone\s*,\s*lead_spam_guard\." + want, src
        ), mod.__name__


def test_정규식이_홈페이지_네_폼과_글자까지_같다():
    """★규칙을 새로 짓지 않았다★ 서버가 홈페이지보다 엄하거나 느슨하면, 화면을
    통과한 신청이 서버에서 튕기거나(고객이 마지막에 막힌다) 화면이 막은 것이
    API 직타로 들어온다."""
    assert guard.PHONE_RE.pattern == r"^010-\d{4}-\d{4}$"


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


def test_상담_형식이_아닌_번호는_422_로_거절한다(client):
    resp = client.post("/api/v1/consult/submit", json=_consult_body(phone="01012345678"))
    assert resp.status_code == 422
    assert "고객센터로 문의" in str(resp.json()["detail"])  # 대표번호는 적지 않는다


def test_상담_정상_번호는_평소대로_접수된다(client):
    """★가장 중요한 방향★ 화면을 거쳐 오는 신청은 이미 같은 규칙을 통과했다."""
    from unittest.mock import patch

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body(phone="010-4321-8765"))
    assert resp.status_code == 200, resp.text


def test_상담_앞뒤_공백이_붙어도_접수되고_공백은_저장되지_않는다(client):
    """복사·붙여넣기로 공백이 딸려 오는 일은 흔하다 — 그것 때문에 막지 않는다."""
    from unittest.mock import patch

    from app.db.database import SessionLocal
    from app.models.models import ConsultLead

    with patch("app.api.routes.consult.send_consult_alert", return_value=None):
        resp = client.post("/api/v1/consult/submit", json=_consult_body(phone=" 010-3333-4444 "))
    assert resp.status_code == 200, resp.text

    db = SessionLocal()
    try:
        lead = (
            db.query(ConsultLead)
            .filter(ConsultLead.phone == "010-3333-4444")
            .first()
        )
        assert lead is not None, "공백을 턴 한 벌이 저장돼야 한다"
    finally:
        db.close()


def test_무료체험_형식이_아닌_번호는_계정을_만들기_전에_거절한다(client):
    """★이 경로는 막지 못하면 계정과 라이선스 키가 실제로 발급된다★
    전화를 걸 수 없는 신청마다 쓰레기 계정이 하나씩 생기는 자리다."""
    from app.db.database import SessionLocal
    from app.models.models import User

    db = SessionLocal()
    try:
        before = db.query(User).count()
    finally:
        db.close()

    resp = client.post("/api/v1/trial/register", json={
        "full_name": "홍길동",
        "investment_amount": "3000",
        "phone": "01099990002",
        "broker": "kiwoom",
    })
    assert resp.status_code == 422
    assert "고객센터로 문의" in str(resp.json()["detail"])  # 대표번호는 적지 않는다

    db = SessionLocal()
    try:
        assert db.query(User).count() == before, "거절했는데 계정이 생겼다"
    finally:
        db.close()


def test_허니팟과_요청제한이_전화번호보다_먼저다(client):
    """★PHP 원본과 같은 순서 — 허니팟 → 요청제한 → 전화번호★

    번호가 형식이 아니어도 **허니팟이 먼저** 답해야 한다. 순서가 뒤집히면
    봇에게 「허니팟이 있다」가 아니라 「번호 형식이 틀렸다」를 알려 주게 된다.
    """
    resp = client.post("/api/v1/consult/submit", json=_consult_body(
        phone="01012345678", website_url="http://spam.example",
    ))
    assert resp.status_code == 400, resp.text          # 422 가 아니라 허니팟의 400
