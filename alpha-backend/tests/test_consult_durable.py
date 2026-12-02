"""상담 신청이 실제로 서버에 남는지 — 접수 원본(consult_leads) 테스트.

★무엇을 못박는가★ 이 라우트는 예전에 이름·전화·문의 내용을 **텔레그램으로 한 번
쏘는 것 말고는 아무 데도 저장하지 않으면서** 고객에게 「상담 신청이 완료되었습니다.
담당자가 곧 연락드리겠습니다」라고 답했다. 알림이 실패해도 같은 문구였다.
남는 것은 전화번호가 마스킹된 로그 한 줄뿐이라 되찾을 수도 없었다.

여기 테스트는 그 자리가 다시 열리지 않게 한다:
  1. 접수는 텔레그램보다 **먼저** 저장된다 — 알림이 실패해도 신청서가 남는다.
  2. 알림이 실제로 나갔는지를 사실대로 적는다(`telegram_sent`).
  3. 저장도 알림도 못 했으면 **접수됐다고 말하지 않는다**(503).
  4. 운영자 목록은 인증 없이는 열리지 않는다.
"""

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture(autouse=True)
def _ensure_table():
    """신규 테이블 — 운영에서는 main.py lifespan 의 create_all 이 만든다."""
    from app.db.database import Base, engine
    import app.models.models  # noqa: F401 — Base.metadata 등록
    Base.metadata.create_all(bind=engine)


def _latest_lead():
    from app.db.database import SessionLocal
    from app.models.models import ConsultLead
    db = SessionLocal()
    try:
        return db.query(ConsultLead).order_by(ConsultLead.id.desc()).first()
    finally:
        db.close()


def _submit(client, **over):
    payload = {
        "name": "저장확인",
        "phone": "010-7777-1234",
        "message": "상담 신청이 서버에 남는지 확인합니다.",
    }
    payload.update(over)
    return client.post("/api/v1/consult/submit", json=payload)


# ══════════════════════════════════════════════════════════════════════════
# 1. 알림이 실패해도 신청서는 남는다
# ══════════════════════════════════════════════════════════════════════════

class TestLeadIsSaved:

    def test_saved_even_when_telegram_fails(self, client):
        """텔레그램이 터져도 접수 원본은 DB 에 남는다."""
        with patch("app.api.routes.consult.send_consult_alert",
                   side_effect=RuntimeError("telegram down")):
            resp = _submit(client, message="알림이 실패해도 남아야 합니다.")
        assert resp.status_code == 200
        body = resp.json()
        assert body["ok"] is True
        assert body["saved"] is True        # 저장은 됐다
        assert body["notified"] is False    # 알림은 못 갔다 — 숨기지 않는다

        lead = _latest_lead()
        assert lead is not None
        assert lead.name == "저장확인"
        assert lead.phone == "010-7777-1234"
        assert "알림이 실패해도" in lead.message
        assert lead.telegram_sent is False

    def test_phone_digits_are_stored_for_lookup(self, client):
        """포맷이 달라도 찾을 수 있게 숫자만 따로 남긴다."""
        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            _submit(client, phone="010-2222-3333", message="숫자 보관을 확인합니다.")
        lead = _latest_lead()
        assert lead.phone_digits == "01022223333"

    def test_category_and_source_are_stored(self, client):
        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            _submit(client, category="pricing", utm_source="naver",
                    message="요금 문의드립니다. 등급별 차이가 궁금합니다.")
        lead = _latest_lead()
        assert lead.category == "pricing"
        assert lead.utm_source == "naver"


# ══════════════════════════════════════════════════════════════════════════
# 2. 알림 발송 여부를 사실대로 적는다 (§178)
# ══════════════════════════════════════════════════════════════════════════

class TestTelegramFlagIsFact:

    def test_marked_sent_only_when_actually_sent(self, client):
        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            resp = _submit(client, message="알림이 나간 경우를 확인합니다.")
        assert resp.json()["notified"] is True
        assert _latest_lead().telegram_sent is True

    def test_falsy_return_is_not_sent(self, client):
        """봇이 False/None 을 돌려준 것은 '보냈다'가 아니다."""
        with patch("app.api.routes.consult.send_consult_alert", return_value=None):
            resp = _submit(client, message="알림 미발송을 확인합니다.")
        assert resp.json()["notified"] is False
        assert _latest_lead().telegram_sent is False


# ══════════════════════════════════════════════════════════════════════════
# 3. 아무 데도 안 남았으면 접수됐다고 말하지 않는다
# ══════════════════════════════════════════════════════════════════════════

class TestNoSilentLoss:

    def test_returns_503_when_neither_saved_nor_notified(self, client):
        """저장 실패 + 알림 실패 → 「곧 연락드리겠습니다」라고 하지 않는다."""
        from app.models import models as m
        with patch.object(m.ConsultLead, "__init__",
                          side_effect=RuntimeError("db down")), \
             patch("app.api.routes.consult.send_consult_alert", return_value=False):
            resp = _submit(client, message="둘 다 실패하는 경우를 확인합니다.")
        assert resp.status_code == 503
        assert "다시 시도" in resp.json()["detail"]

    def test_still_ok_when_save_fails_but_telegram_sent(self, client):
        """알림이 나갔으면 접수는 접수다 — 다만 saved=False 로 사실을 적는다."""
        from app.models import models as m
        with patch.object(m.ConsultLead, "__init__",
                          side_effect=RuntimeError("db down")), \
             patch("app.api.routes.consult.send_consult_alert", return_value=True):
            resp = _submit(client, message="저장만 실패하는 경우를 확인합니다.")
        assert resp.status_code == 200
        body = resp.json()
        assert body["ok"] is True
        assert body["saved"] is False
        assert body["notified"] is True


# ══════════════════════════════════════════════════════════════════════════
# 4. 운영자 목록 — 인증 없이는 못 연다
# ══════════════════════════════════════════════════════════════════════════

class TestAdminList:

    def test_requires_auth(self, client):
        resp = client.get("/api/v1/consult/leads")
        assert resp.status_code in (401, 403)

    def test_lists_newest_first_for_admin(self, client):
        """운영자 계정이 DB 에 미리 있어야 하는 테스트가 아니다 — 여기서 직접
        만든다. 종전에는 이미 있는 admin row 를 찾아 쓰고, 없으면 조용히
        `pytest.skip` 해 이 목록 조회 자체가 한 번도 검증 안 돼도 "통과"로
        보였다(§178). 전수 실행 순서가 admin row 를 안 만들어 둔 회에는
        이 검증이 통째로 비어 있었다."""
        from main import app
        from app.api.deps import get_current_admin
        from app.db.database import SessionLocal
        from app.models.models import User
        from app.core.security import get_password_hash

        db = SessionLocal()
        try:
            # get-or-create — alpha.db 는 테스트 사이에 남으므로 매 실행마다
            # 새로 만들면 두 번째 실행부터 `username` unique 제약에 걸린다.
            admin = db.query(User).filter(User.username == "consult_admin_fixture").first()
            if admin is None:
                admin = User(
                    username="consult_admin_fixture",
                    email="consult_admin_fixture@example.com",
                    hashed_password=get_password_hash("fixture-secret-123"),
                    is_admin=True,
                    is_active=True,
                )
                db.add(admin)
                db.commit()
            admin_id = admin.id
        finally:
            db.close()

        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            _submit(client, name="목록확인", message="목록에 최신순으로 뜨는지 봅니다.")

        def _fake_admin():
            db2 = SessionLocal()
            try:
                return db2.query(User).filter(User.id == admin_id).first()
            finally:
                db2.close()

        app.dependency_overrides[get_current_admin] = _fake_admin
        try:
            resp = client.get("/api/v1/consult/leads?limit=5")
        finally:
            app.dependency_overrides.pop(get_current_admin, None)

        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] >= 1
        assert body["items"][0]["name"] == "목록확인"
        assert body["items"][0]["telegram_sent"] is True
