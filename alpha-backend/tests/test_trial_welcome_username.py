"""무료체험 환영 안내가 «아이디» 를 말하는가 — 조각 ᵈʳᵛ-ᵗʳˡⁱᵈ (2026-10-01).

★고친 결함★ 홈페이지 무료체험(`POST /api/v1/trial/register`)은 아이디를 **서버가
짓는다**(`trial.py:_generate_username` — `홍길동12345` 꼴). 그 값은 응답 JSON 에
담기지만, 실제로 배포된 카페24 성공 화면은 그것을 **0글자** 그린다
(`_homepage_cafe24/js/alpha-trial.js:380` — 「신청이 완료되었습니다! 영업일 1일
이내로 연락드리겠습니다. 🎉」 한 줄뿐이다). 환영 메일·앱 알림함에도 없었다.

그래서 그 고객이 제 아이디를 **볼 자리가 0곳**이었고, 세션이 끊기면 ::
  · 로그인 — `auth_service.login_user` 는 `User.username` 만 본다(이메일 로그인 없음).
  · 아이디 찾기 — 백엔드 라우트가 **0곳**이다(`Step1Login.tsx:194` 가 이미 적어 뒀다).
  · 휴대폰 비밀번호 재설정 — `ResetByPhoneRequest.username` 이 아이디를 **요구한다**.
  · 이메일 재설정 — 폼에서 이메일을 비운 가입은 주소가
    `01099991234@trial.alpha.local` 이라(`trial.py`) 고객이 알 수도 받을 수도 없다.
즉 돌아갈 길이 한 개도 없었다.

★비밀번호는 여기서 확인하지 않는다 — «없어야 한다» 를 확인한다★ 임시 비밀번호를
평문으로 흘리지 않는다(CLAUDE.md 보안 원칙). 아이디를 알면 「비밀번호 찾기」로
고객이 직접 정한다.
"""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.services import notification_service as ns


# ══════════════════════════════════════════════════════════════════════════
# 문구 한 벌 — 알림함
# ══════════════════════════════════════════════════════════════════════════

def test_알림함이_아이디를_말한다():
    body = ns._welcome_inbox_content("KEY-001", "키움증권", "2026-10-08", "홍길동12345")
    assert "아이디: 홍길동12345" in body


def test_알림함_아이디가_라이센스_다음_맨_위다():
    """고객이 적어 둬야 하는 값이라 스크롤 없이 먼저 보여야 한다."""
    body = ns._welcome_inbox_content("KEY-001", "키움증권", "2026-10-08", "홍길동12345")
    assert body.index("아이디:") < body.index("연동 증권사:")
    assert body.index("아이디:") < body.index("체험 종료일:")


@pytest.mark.parametrize("uid", ["", "   ", None])
def test_알림함_아이디를_모르면_줄_자체가_없다(uid):
    """§178 — 빈칸을 그리면 «모른다» 가 «없다» 로 읽힌다."""
    body = ns._welcome_inbox_content("KEY-001", "키움증권", "2026-10-08", uid)
    assert "아이디" not in body


def test_알림함_종전_호출_모양이_그대로다():
    """인자 넷을 안 넘기던 곳이 한 줄도 안 깨진다."""
    body = ns._welcome_inbox_content("KEY-001", "키움증권", "2026-10-08")
    assert "KEY-001" in body and "아이디" not in body


# ══════════════════════════════════════════════════════════════════════════
# 문구 한 벌 — 메일
# ══════════════════════════════════════════════════════════════════════════

def test_메일이_아이디와_되찾는_길을_말한다():
    html = ns._welcome_template("홍길동", "KEY-001", "키움증권", "2026-10-08", "홍길동12345")
    assert "아이디" in html
    assert "홍길동12345" in html
    # 비밀번호를 안 적는 대신 «어디서 정하는지» 를 가리켜야 길이 끊기지 않는다.
    assert "비밀번호 찾기" in html


def test_메일_아이디_줄이_라이센스_키_줄보다_위다():
    html = ns._welcome_template("홍길동", "KEY-001", "키움증권", "2026-10-08", "홍길동12345")
    assert html.index("홍길동12345") < html.index("KEY-001")


@pytest.mark.parametrize("uid", ["", "   ", None])
def test_메일_아이디를_모르면_줄도_안내도_없다(uid):
    html = ns._welcome_template("홍길동", "KEY-001", "키움증권", "2026-10-08", uid)
    assert "아이디" not in html
    assert "비밀번호 찾기" not in html


def test_메일_종전_호출_모양이_그대로다():
    html = ns._welcome_template("홍길동", "KEY-001", "키움증권", "2026-10-08")
    assert "KEY-001" in html and "아이디" not in html


def test_남은_중괄호가_없다():
    """f-string 에 끼워 넣은 칸이 글자 그대로 새어 나오지 않는가."""
    html = ns._welcome_template("홍길동", "KEY-001", "키움증권", "2026-10-08", "홍길동12345")
    assert "{id_row}" not in html and "{id_note}" not in html


# ══════════════════════════════════════════════════════════════════════════
# 라우트가 실제로 그 값을 넘기는가
# ══════════════════════════════════════════════════════════════════════════

@pytest.fixture
def client():
    import main  # noqa: F401
    from main import app
    import app.db.database as db_module

    original_engine = db_module.engine
    original_sessionlocal = db_module.SessionLocal

    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    db_module.engine = test_engine
    db_module.SessionLocal = TestingSessionLocal
    db_module.Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    from app.db.database import get_db
    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    app.dependency_overrides.clear()
    db_module.engine = original_engine
    db_module.SessionLocal = original_sessionlocal
    db_module.Base.metadata.drop_all(bind=test_engine)


PAYLOAD = {
    "full_name": "홍길동",
    "investment_amount": "500만원",
    "phone": "010-9911-0001",
    "broker": "키움증권",
}


def test_라우트가_응답과_같은_아이디를_환영에_넘긴다(client):
    with patch("app.api.routes.trial.send_trial_alert"), \
         patch("app.api.routes.trial.send_welcome_notification") as welcome:
        resp = client.post("/api/v1/trial/register", json=PAYLOAD)

    assert resp.status_code == 200, resp.text
    kwargs = welcome.call_args.kwargs
    assert kwargs["username"] == resp.json()["username"], (
        "고객이 메일·알림함에서 읽는 아이디가 실제 로그인 아이디와 달라선 안 된다"
    )
    assert kwargs["username"], "아이디가 빈 값으로 넘어갔다"


def test_환영_어디에도_임시_비밀번호가_없다(client):
    """평문 비밀번호를 응답·메일·알림함으로 흘리지 않는다(CLAUDE.md 보안 원칙).

    이 라우트가 짓는 임시 비밀번호를 **눈에 띄는 표식**으로 바꿔 놓고, 그 표식이
    고객에게 가는 어느 글자에도 섞이지 않는지 본다.
    """
    SENTINEL = "TEMPPWSENTINEL1"
    with patch("app.api.routes.trial.send_trial_alert"), \
         patch("app.api.routes.trial._generate_temp_password", return_value=SENTINEL), \
         patch("app.api.routes.trial.send_welcome_notification") as welcome:
        resp = client.post("/api/v1/trial/register", json=dict(PAYLOAD, phone="010-9911-0002"))

    assert resp.status_code == 200, resp.text
    assert SENTINEL not in resp.text
    assert "password" not in resp.json()

    kw = welcome.call_args.kwargs
    assert SENTINEL not in "".join(str(v) for v in kw.values())
    html = ns._welcome_template(
        kw["full_name"], kw["license_key"], kw["broker"], kw["trial_end"], kw["username"]
    )
    body = ns._welcome_inbox_content(
        kw["license_key"], kw["broker"], kw["trial_end"], kw["username"]
    )
    assert SENTINEL not in html and SENTINEL not in body
