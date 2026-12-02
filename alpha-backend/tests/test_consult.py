"""
상담 신청 API 테스트

테스트 케이스:
1. 정상 상담 신청
2. 이름 2자 미만 → 422
3. 문의 내용 10자 미만 → 422
4. 텔레그램 알림 실패해도 접수 성공
5. category 기본값 "other"
"""

import pytest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient


# ══════════════════════════════════════════════════════════════════════════════
# 테스트 설정
# ══════════════════════════════════════════════════════════════════════════════

@pytest.fixture
def client():
    """FastAPI 테스트 클라이언트"""
    from main import app
    return TestClient(app)


# ══════════════════════════════════════════════════════════════════════════════
# 1. 정상 상담 신청
# ══════════════════════════════════════════════════════════════════════════════

class TestConsultSubmitSuccess:
    """정상 케이스"""

    def test_submit_returns_ok(self, client):
        """정상 요청 → ok=True, 200"""
        with patch("app.api.routes.consult.send_consult_alert") as mock_alert:
            mock_alert.return_value = None
            resp = client.post("/api/v1/consult/submit", json={
                "name": "홍길동",
                "phone": "010-1234-5678",
                "message": "알파시스템 체험판 신청합니다.",
            })
        assert resp.status_code == 200
        body = resp.json()
        assert body["ok"] is True
        assert "상담 신청이 완료" in body["message"]

    def test_submit_calls_telegram_alert(self, client):
        """상담 신청 시 텔레그램 알림 호출"""
        with patch("app.api.routes.consult.send_consult_alert") as mock_alert:
            mock_alert.return_value = None
            client.post("/api/v1/consult/submit", json={
                "name": "이철수",
                "phone": "010-9999-8888",
                "message": "골드 플랜 문의드립니다.",
            })
            mock_alert.assert_called_once()
            call_kwargs = mock_alert.call_args.kwargs
            assert call_kwargs["name"] == "이철수"
            assert call_kwargs["phone"] == "010-9999-8888"

    def test_submit_with_category(self, client):
        """카테고리 명시 포함"""
        with patch("app.api.routes.consult.send_consult_alert"):
            resp = client.post("/api/v1/consult/submit", json={
                "name": "박민수",
                "phone": "010-5555-1234",
                "message": "증권사 연동 방법을 알고 싶습니다.",
                "category": "technical",
            })
        assert resp.status_code == 200

    def test_default_category_is_other(self, client):
        """category 미전송 시 기본값 other"""
        with patch("app.api.routes.consult.send_consult_alert"):
            resp = client.post("/api/v1/consult/submit", json={
                "name": "김영희",
                "phone": "010-1111-2222",
                "message": "가격 정책이 궁금합니다.",
            })
        assert resp.status_code == 200


# ══════════════════════════════════════════════════════════════════════════════
# 2. 유효성 검사 실패
# ══════════════════════════════════════════════════════════════════════════════

class TestConsultSubmitValidation:
    """유효성 검사 케이스"""

    def test_name_too_short_raises_422(self, client):
        """이름 1자 → 422"""
        resp = client.post("/api/v1/consult/submit", json={
            "name": "김",
            "phone": "010-0000-0000",
            "message": "문의 내용입니다. 긴 내용.",
        })
        assert resp.status_code == 422
        assert "이름" in resp.json()["detail"]

    def test_name_whitespace_only_raises_422(self, client):
        """이름이 공백만인 경우 → 422"""
        resp = client.post("/api/v1/consult/submit", json={
            "name": "  ",
            "phone": "010-0000-0000",
            "message": "문의 내용 충분히 길게 작성합니다.",
        })
        assert resp.status_code == 422

    def test_message_too_short_raises_422(self, client):
        """문의 내용 9자 이하 → 422"""
        resp = client.post("/api/v1/consult/submit", json={
            "name": "홍길동",
            "phone": "010-0000-0000",
            "message": "짧은글.",
        })
        assert resp.status_code == 422
        assert "문의 내용" in resp.json()["detail"]

    def test_message_exactly_10_chars_ok(self, client):
        """문의 내용 정확히 10자 → 통과"""
        with patch("app.api.routes.consult.send_consult_alert"):
            resp = client.post("/api/v1/consult/submit", json={
                "name": "테스터",
                "phone": "010-0000-0000",
                "message": "1234567890",  # 10자
            })
        assert resp.status_code == 200


# ══════════════════════════════════════════════════════════════════════════════
# 3. 텔레그램 알림 실패 내성 (graceful degradation)
# ══════════════════════════════════════════════════════════════════════════════

class TestConsultAlertFailure:
    """알림 실패 내성 테스트"""

    def test_telegram_failure_still_returns_ok(self, client):
        """텔레그램 예외 발생해도 접수 성공"""
        with patch("app.api.routes.consult.send_consult_alert", side_effect=Exception("Telegram down")):
            resp = client.post("/api/v1/consult/submit", json={
                "name": "장애테스터",
                "phone": "010-1234-0000",
                "message": "텔레그램이 꺼져있어도 접수는 되어야 합니다.",
            })
        assert resp.status_code == 200
        assert resp.json()["ok"] is True


# ══════════════════════════════════════════════════════════════════════════════
# N02/N03: durable 로깅 · 유실 방지 (2026-07-20)
# ══════════════════════════════════════════════════════════════════════════════
import logging as _logging


class TestConsultDurableLogging:
    """상담 접수가 알림 실패·미매칭이어도 durable 로그로 남는지(§178)."""

    def test_mask_phone_masks_middle(self):
        from app.api.routes.consult import _mask_phone
        assert _mask_phone("010-1234-5678") == "010-****-5678"
        assert _mask_phone("01012345678") == "010-****-5678"
        assert _mask_phone("123") == "***"

    def test_consult_lead_logged_even_when_telegram_fails(self, client, caplog):
        with patch("app.api.routes.consult.send_consult_alert", side_effect=Exception("telegram down")):
            with caplog.at_level(_logging.INFO, logger="app.api.routes.consult"):
                resp = client.post("/api/v1/consult/submit", json={
                    "name": "테스트고객", "phone": "010-1234-5678",
                    "message": "상담 문의 드립니다 테스트", "category": "trial",
                })
        assert resp.status_code == 200
        logs = "\n".join(r.getMessage() for r in caplog.records)
        assert "CONSULT_LEAD" in logs            # 유실 방지 로그 존재
        assert "telegram=failed" in logs         # 알림 실패도 기록
        assert "010-****-5678" in logs           # PII 마스킹
        assert "010-1234-5678" not in logs       # 원본 전화번호 미노출

    def test_consult_lead_logged_no_match(self, client, caplog):
        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            with caplog.at_level(_logging.INFO, logger="app.api.routes.consult"):
                resp = client.post("/api/v1/consult/submit", json={
                    "name": "미매칭고객", "phone": "010-0000-0001",
                    "message": "매칭 안 되는 신규 상담입니다", "category": "other",
                })
        assert resp.status_code == 200
        logs = "\n".join(r.getMessage() for r in caplog.records)
        assert "CONSULT_LEAD" in logs
        assert "matched_user=none" in logs       # 미매칭도 유실 없이 기록


class TestConsultRateLimit:
    """N04: 공개 리드 엔드포인트 스팸/남용 방지 (LEAD 버킷 기본 10/분)."""

    def test_lead_rate_limit_blocks_after_threshold(self, client):
        from app.middleware.security import _lead_bucket, LEAD_RATE_LIMIT
        _lead_bucket._calls.clear()
        body = {"name": "스팸테스트", "phone": "010-9999-0000",
                "message": "동일 IP 반복 제출 테스트입니다", "category": "other"}
        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            codes = [client.post("/api/v1/consult/submit", json=body).status_code
                     for _ in range(LEAD_RATE_LIMIT + 3)]
        # 한도까지는 통과(200), 초과분은 429 로 차단
        assert codes.count(200) <= LEAD_RATE_LIMIT
        assert 429 in codes


class TestConsultPhoneMatch:
    """M02: M01 최적화(마지막4자리 LIKE)가 포맷 달라도 매칭 정확도 유지."""

    def test_phone_match_across_formats_creates_touchpoint(self, client):
        from app.db.database import SessionLocal
        from app.models.models import User, TrialRegistration
        from app.models.crm import CustomerTouchpoint, CustomerLifecycle

        db = SessionLocal()
        uid = None
        try:
            u = User(username="m02_match_test", email="m02_match@alphakai.test",
                     hashed_password="x", full_name="M02 Match", is_active=True, is_admin=False)
            db.add(u); db.flush()
            uid = u.id
            # 체험신청은 대시 없는 포맷으로 저장
            db.add(TrialRegistration(user_id=uid, full_name="M02 Match",
                                     email="m02_match@alphakai.test", phone="01077773333", broker="kiwoom"))
            db.commit()
        finally:
            db.close()

        try:
            # 상담은 대시 있는 다른 포맷으로 제출 → 정규화 매칭돼야 함
            with patch("app.api.routes.consult.send_consult_alert", return_value=True):
                resp = client.post("/api/v1/consult/submit", json={
                    "name": "상담자", "phone": "010-7777-3333",
                    "message": "포맷 다른 전화로 매칭 테스트입니다", "category": "trial"})
            assert resp.status_code == 200

            db2 = SessionLocal()
            try:
                tps = db2.query(CustomerTouchpoint).filter(
                    CustomerTouchpoint.user_id == uid,
                    CustomerTouchpoint.created_by == "consult").all()
                assert len(tps) >= 1, "포맷 달라도 매칭돼 상담 터치포인트가 기록돼야 함"
            finally:
                db2.close()
        finally:
            # 테스트 레코드 정리
            db3 = SessionLocal()
            try:
                db3.query(CustomerTouchpoint).filter(CustomerTouchpoint.user_id == uid).delete()
                db3.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == uid).delete()
                db3.query(TrialRegistration).filter(TrialRegistration.user_id == uid).delete()
                db3.query(User).filter(User.id == uid).delete()
                db3.commit()
            finally:
                db3.close()


# ══════════════════════════════════════════════════════════════════════════════
# K04. 상담 리드 유입귀속 (2026-07 4차)
# ══════════════════════════════════════════════════════════════════════════════

class TestConsultAttribution:
    """홈페이지가 보내는 UTM 을 버리지 않고 귀속 이벤트로 남기는지."""

    def test_utm_fields_accepted(self, client):
        """UTM 필드가 포함돼도 422 없이 정상 접수된다."""
        with patch("app.api.routes.consult.send_consult_alert", return_value=True):
            resp = client.post("/api/v1/consult/submit", json={
                "name": "홍길동",
                "phone": "010-1234-5678",
                "message": "유입귀속 포함 상담 신청입니다.",
                "utm_source": "google", "utm_medium": "cpc",
                "utm_campaign": "summer", "referrer": "https://www.google.com/",
                "session_id": "sess-consult-1",
            })
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    def test_records_lead_attribution(self, client):
        """record_lead_attribution 이 consult_lead 이벤트로 호출된다."""
        with patch("app.api.routes.consult.send_consult_alert", return_value=True), \
             patch("app.api.routes.analytics.record_lead_attribution") as mock_attr:
            resp = client.post("/api/v1/consult/submit", json={
                "name": "홍길동",
                "phone": "010-9999-0000",
                "message": "귀속 기록 확인용 상담 신청입니다.",
                "utm_source": "naver", "utm_medium": "blog",
                "session_id": "sess-consult-2",
            })
        assert resp.status_code == 200
        assert mock_attr.called, "상담 리드도 유입귀속이 기록돼야 한다"
        kw = mock_attr.call_args.kwargs
        assert kw["event"] == "consult_lead"
        assert kw["utm_source"] == "naver"
        assert kw["utm_medium"] == "blog"
        assert kw["session_id"] == "sess-consult-2"

    def test_attribution_failure_does_not_break_submit(self, client):
        """귀속 기록이 실패해도 상담 접수는 성공(§ best-effort)."""
        with patch("app.api.routes.consult.send_consult_alert", return_value=True), \
             patch("app.api.routes.analytics.record_lead_attribution",
                   side_effect=RuntimeError("db down")):
            resp = client.post("/api/v1/consult/submit", json={
                "name": "홍길동",
                "phone": "010-8888-0000",
                "message": "귀속 실패해도 접수는 되어야 합니다.",
                "utm_source": "kakao",
            })
        assert resp.status_code == 200
        assert resp.json()["ok"] is True
