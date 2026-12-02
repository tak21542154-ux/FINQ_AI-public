"""무료체험 신청(`/api/v1/trial/register`)이 «접속 기록»에 줄을 남기는가
(2026-09-30 · 조각 ᵈʳᵛ-ᵗʳˡᵃᶜˡ).

★왜 이 시험이 필요한가★ 이 라우트는 홈페이지 신청서(`_homepage_cafe24/trial.php` ·
`js/alpha-trial.js` · `doc/experience.php` · `alpha-web-trading/src/components/
FreeTrialForm.tsx` 가 부른다)로 들어온 고객에게 **실제 액세스/리프레시 토큰을 들려
보내는 살아 있는 로그인 길**이다(`trial.py` `create_access_token`). 그런데
`record_access` 호출이 **0건**이었다 — 데스크톱 `/api/auth/register`·
`/api/auth/trial-signup` 은 둘 다 같은 자리에 `login` 을 적는데(`auth.py:56`·`:224`)
같은 일을 하는 이 길만 안 적었다.

그래서 홈페이지로 가입한 고객의 「내 기록 › 접속」에는 **가입한 그 순간**이 0건이었다.
비밀번호 세 자리(ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)·로그아웃(ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ)·이메일 변경(ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ)·
소셜(ᵈʳᵛ-ˢᵒᶜᵃᶜˡ)과 **같은 꼴**이다: 읽는 쪽은 이름표까지 다 갖춰 놓고 적는 쪽만 0곳.

검증 항목:
  1. 토큰을 들려 보내는 회에 `login` 1줄이 본인 user_id 로 남는다
  2. 그 값이 `VALID_EVENTS` 안에 있다 — 화면이 영문 원문(`unknown`)을 찍지 않는다
  3. ★전화번호 중복이라 토큰을 **안** 준 회는 줄을 안 남긴다★(§178)
  4. ★전화번호 형식 오류로 토큰을 **안** 준 회도 줄을 안 남긴다★(§178)
  5. ★허니팟에 걸려 토큰을 **안** 준 회도 줄을 안 남긴다★(§178)
  6. 기록이 터져도 무료체험 신청은 그대로 마쳐진다 (best-effort)
"""
import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes.access_logs import VALID_EVENTS


@pytest.fixture
def client():
    """FastAPI 테스트 클라이언트 — 테스트마다 격리된 in-memory DB (test_trial.py 와 같은 틀)."""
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


@pytest.fixture
def access_box(monkeypatch):
    """`record_access_from_request` 를 가로채 (event, user_id) 를 모은다.

    ★진짜 DB 를 안 쓰는 까닭★ `_log_access` 는 **격리 세션**으로 적는다(신청
    트랜잭션에 개입하지 않기 위해서다). 여기서는 «부르는가·무엇으로 부르는가» 를
    못 박는다 — 행을 실제로 넣는 일은 `test_access_log.py` 가 본다.
    """
    import app.api.routes.access_logs as al
    box = []

    def _fake(request, *, event, user_id=None, username_tried=None):
        box.append({"event": event, "user_id": user_id})
        return len(box)

    monkeypatch.setattr(al, "record_access_from_request", _fake)
    return box


@pytest.fixture(autouse=True)
def _quiet_rate_limit(monkeypatch):
    """IP 당 요청 제한을 잠재운다 — 한 시험에서 두 번 신청하는 회가 있다.

    ★막는 것만 끈다★ 허니팟(`enforce_honeypot`)·전화번호 형식(`enforce_phone`)은
    그대로 둔다. 그 둘이 «토큰을 안 주는 회» 를 만드는 손잡이라 여기서 살아 있어야 한다.
    """
    from app.services import lead_spam_guard
    monkeypatch.setattr(lead_spam_guard, "enforce", lambda *a, **k: None)


PAYLOAD = {
    "full_name": "홍길동",
    "investment_amount": "500만원",
    "phone": "010-9999-4321",
    "broker": "키움증권",
}


def _register(client, **overrides):
    payload = dict(PAYLOAD, **overrides)
    with patch("app.api.routes.trial.send_trial_alert"), \
         patch("app.api.routes.trial.send_welcome_notification"):
        return client.post("/api/v1/trial/register", json=payload)


class TestTrialRegisterLeavesAccessLog:
    def test_issuing_tokens_records_one_login_line(self, client, access_box):
        """1. 토큰을 들려 보내는 회에 `login` 1줄이 본인 user_id 로 남는다."""
        resp = _register(client, phone="010-1111-0001")
        assert resp.status_code == 200
        assert "access_token" in resp.json()

        assert len(access_box) == 1
        assert access_box[0]["event"] == "login"
        assert access_box[0]["user_id"] == resp.json()["user_id"]

    def test_event_is_a_known_label(self):
        """2. 적는 값이 `VALID_EVENTS` 안에 있다.

        ★이 한 줄이 지키는 것★ `record_access` 는 모르는 값을 `unknown` 으로 갈아 적고,
        그러면 두 기기의 `accessEventLabel('unknown')` 이 원문을 그대로 찍어 고객이
        보안 화면에서 영문 한 낱말을 보게 된다.
        """
        assert "login" in VALID_EVENTS

    def test_duplicate_phone_records_nothing(self, client, access_box):
        """3. ★중복이라 토큰을 **안** 준 회는 줄을 안 남긴다★(§178).

        두 번째 신청은 400 으로 끝나고 토큰을 한 개도 주지 않는다 — 고객이 **들어온
        적이 없는** 회다. 여기에 「로그인」 줄이 서면 보안 화면이 거짓을 말한다.
        """
        first = _register(client, phone="010-2222-0002")
        assert first.status_code == 200
        assert len(access_box) == 1  # 첫 회만

        second = _register(client, phone="010-2222-0002")
        assert second.status_code == 400
        assert len(access_box) == 1  # 늘지 않았다

    def test_bad_phone_format_records_nothing(self, client, access_box):
        """4. ★전화번호 형식 오류 회는 줄을 안 남긴다★(§178)."""
        resp = _register(client, phone="01099990000")
        assert resp.status_code >= 400
        assert access_box == []

    def test_honeypot_records_nothing(self, client, access_box):
        """5. ★허니팟에 걸린 회는 줄을 안 남긴다★(§178) — 폼을 보지 않고 채운 쪽이다."""
        resp = _register(client, phone="010-3333-0003", website_url="http://spam.example")
        assert resp.status_code >= 400
        assert access_box == []

    def test_recording_failure_does_not_break_registration(self, client, monkeypatch):
        """6. 기록이 터져도 무료체험 신청은 그대로 마쳐진다 (best-effort).

        고객이 토큰을 못 받고 돌아가는 것보다, 보안 화면에 줄 하나가 비는 편이 낫다.
        """
        import app.api.routes.access_logs as al

        def _boom(*a, **k):
            raise RuntimeError("access log down")

        monkeypatch.setattr(al, "record_access_from_request", _boom)

        resp = _register(client, phone="010-4444-0004")
        assert resp.status_code == 200
        assert "access_token" in resp.json()
