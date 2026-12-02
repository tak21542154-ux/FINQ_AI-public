"""
무료체험 API 테스트 (test_trial.py)

커버리지:
1. 정상 무료체험 등록
2. 전화번호 중복 등록 → 400
3. 텔레그램 알림 실패해도 등록 성공 (graceful degradation)
4. 체험 상태 조회 — 활성 라이센스
5. 체험 상태 조회 — 존재하지 않는 유저 → 404
6. 정식 전환 — 유효 플랜 (starter / pro / vip)
7. 정식 전환 — 잘못된 플랜 → 400
8. 정식 전환 — 존재하지 않는 유저 → 404
"""

import pytest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


# ══════════════════════════════════════════════════════════════════════════════
# Fixtures
# ══════════════════════════════════════════════════════════════════════════════

@pytest.fixture
def client():
    """FastAPI 테스트 클라이언트 — 테스트마다 격리된 in-memory DB 사용"""
    # main 먼저 임포트해야 모든 모델이 Base.metadata에 등록됨
    import main  # noqa: F401
    from main import app
    import app.db.database as db_module

    # 원본 engine + SessionLocal 백업 (teardown 에서 반드시 둘 다 복원)
    original_engine = db_module.engine
    original_sessionlocal = db_module.SessionLocal

    # 격리된 in-memory SQLite 엔진 생성 — StaticPool로 커넥션 공유 (in-memory 필수)
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    # engine 교체 후 테이블 생성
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
    # ★ engine 뿐 아니라 SessionLocal 도 반드시 복원한다. 과거엔 SessionLocal 복원이
    # 누락돼, 이 픽스처 이후 실행되는 테스트에서 app.db.database.SessionLocal 을 지연
    # 임포트하는 코드(예: audit_service.get_user_timeline)가 폐기된 in-memory 엔진을
    # 계속 참조해 'no such table: user_activity_events' 로 깨졌다(전체 스위트 한정).
    db_module.engine = original_engine
    db_module.SessionLocal = original_sessionlocal
    db_module.Base.metadata.drop_all(bind=test_engine)


VALID_REGISTER_PAYLOAD = {
    "full_name": "홍길동",
    "investment_amount": "500만원",
    "phone": "010-9999-1234",
    "broker": "키움증권",
}


# ══════════════════════════════════════════════════════════════════════════════
# 1. 정상 무료체험 등록
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialRegister:
    """무료체험 등록 정상 케이스"""

    def test_register_returns_200_and_tokens(self, client):
        """정상 등록 → 200 + access_token + refresh_token + license_key 반환"""
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            resp = client.post("/api/v1/trial/register", json=VALID_REGISTER_PAYLOAD)
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert "license_key" in data
        assert data["license_key"].startswith("ALPHA-")
        assert "7일" in data["message"] or "무료체험" in data["message"]

    def test_register_creates_user_and_trial(self, client):
        """등록 후 user_id, username 필드 존재"""
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            payload = dict(VALID_REGISTER_PAYLOAD, phone="010-8888-0001")
            resp = client.post("/api/v1/trial/register", json=payload)
        assert resp.status_code == 200
        data = resp.json()
        assert "user_id" in data
        assert "username" in data
        assert isinstance(data["user_id"], int)


# ══════════════════════════════════════════════════════════════════════════════
# 2. 전화번호 중복 방지
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialDuplicate:
    """중복 전화번호 등록 거부"""

    def test_duplicate_phone_returns_400(self, client):
        """같은 전화번호로 2번 등록 → 두 번째는 400"""
        phone = "010-7777-0099"
        payload = dict(VALID_REGISTER_PAYLOAD, phone=phone)
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            resp1 = client.post("/api/v1/trial/register", json=payload)
            resp2 = client.post("/api/v1/trial/register", json=payload)
        assert resp1.status_code == 200
        assert resp2.status_code == 400
        assert "이미" in resp2.json()["detail"]


# ══════════════════════════════════════════════════════════════════════════════
# 3. 텔레그램 알림 실패 내성
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialAlertFailure:
    """알림 실패해도 등록은 성공해야 한다"""

    def test_telegram_failure_still_registers(self, client):
        """send_trial_alert 예외 발생해도 200 반환"""
        with patch("app.api.routes.trial.send_trial_alert", side_effect=Exception("Telegram down")), \
             patch("app.api.routes.trial.send_welcome_notification"):
            payload = dict(VALID_REGISTER_PAYLOAD, phone="010-6666-0002")
            resp = client.post("/api/v1/trial/register", json=payload)
        assert resp.status_code == 200
        assert "license_key" in resp.json()


# ══════════════════════════════════════════════════════════════════════════════
# 4. 체험 상태 조회
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialStatus:
    """무료체험 상태 조회"""

    def test_status_active_user(self, client):
        """등록된 유저의 체험 상태 조회 → 200 + days_left >= 0"""
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            payload = dict(VALID_REGISTER_PAYLOAD, phone="010-5555-0003")
            reg_resp = client.post("/api/v1/trial/register", json=payload)
        assert reg_resp.status_code == 200
        user_id = reg_resp.json()["user_id"]

        status_resp = client.get(f"/api/v1/trial/status/{user_id}")
        assert status_resp.status_code == 200
        data = status_resp.json()
        assert data["user_id"] == user_id
        assert data["days_left"] >= 0
        assert "license_key" in data

    def test_status_nonexistent_user_returns_404(self, client):
        """존재하지 않는 user_id → 404"""
        resp = client.get("/api/v1/trial/status/999999")
        assert resp.status_code == 404


# ══════════════════════════════════════════════════════════════════════════════
# 5. 정식 전환
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialConvert:
    """무료체험 → 정식 회원 전환"""

    def _register_user(self, client, phone: str) -> int:
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            resp = client.post("/api/v1/trial/register", json=dict(VALID_REGISTER_PAYLOAD, phone=phone))
        assert resp.status_code == 200
        return resp.json()["user_id"]

    # ★번호를 플랜 이름으로 지어내지 않는다★ 예전에는
    # `f"010-4444-{plan[:3].upper()}"[:15].ljust(13,"0")` 로 만들어
    # `010-4444-STA0` · `010-4444-PRO0` · `010-4444-VIP0` 을 넣고 있었다 —
    # **사람이 쓸 수 없는 번호**다. 접수가 그걸 받아 주는 동안은 안 보였지만,
    # 형식 판정(`enforce_phone`)이 실제 경로에 붙자 세 건이 그대로 422 로 튕겼다.
    # 플랜마다 달라야 하는 이유는 «중복 전화번호» 검사에 걸리지 않기 위함뿐이므로,
    # 맞는 형식 안에서 뒷자리만 가른다.
    PLAN_PHONES = {"starter": "010-4444-0001", "pro": "010-4444-0002", "vip": "010-4444-0003"}

    @pytest.mark.parametrize("plan", ["starter", "pro", "vip"])
    def test_convert_valid_plans(self, client, plan):
        """starter / pro / vip 플랜 전환 → 200 + license_key 반환"""
        user_id = self._register_user(client, self.PLAN_PHONES[plan])
        resp = client.post("/api/v1/trial/convert", json={"user_id": user_id, "plan": plan})
        assert resp.status_code == 200
        data = resp.json()
        assert data["plan"] == plan
        assert data["license_key"].startswith("ALPHA-")

    def test_convert_invalid_plan_returns_400(self, client):
        """잘못된 플랜명 → 400"""
        user_id = self._register_user(client, "010-3333-0004")
        resp = client.post("/api/v1/trial/convert", json={"user_id": user_id, "plan": "enterprise"})
        assert resp.status_code == 400

    def test_convert_nonexistent_user_returns_404(self, client):
        """존재하지 않는 user_id 전환 → 404"""
        resp = client.post("/api/v1/trial/convert", json={"user_id": 999888, "plan": "starter"})
        assert resp.status_code == 404

    def test_admin_convert_targets_request_user_not_self(self, client):
        """IDOR 회귀 방지: 어드민(override_auth 고정 id=1)이 다른 유저(id=2)를 전환하면
        대상(2번)의 라이선스만 바뀌고 어드민 본인(1번)은 그대로 trial 로 남아야 한다.
        (과거엔 body 의 user_id 를 무시하고 current_user.id 만 전환해 어드민 본인
        계정이 바뀌었다 — Q-155)"""
        admin_id = self._register_user(client, "010-2222-0010")  # override_auth 고정 id=1 과 일치
        target_id = self._register_user(client, "010-2222-0011")  # id=2
        assert admin_id == 1
        assert target_id == 2

        resp = client.post("/api/v1/trial/convert", json={"user_id": target_id, "plan": "pro"})
        assert resp.status_code == 200
        assert resp.json()["user_id"] == target_id

        target_status = client.get(f"/api/v1/trial/status/{target_id}").json()
        assert target_status["status"] == "pro"

        admin_status = client.get(f"/api/v1/trial/status/{admin_id}").json()
        assert admin_status["status"] == "trial"


# ══════════════════════════════════════════════════════════════════════════════
# 9. 상담 맥락 저장 — 투자예정금액 + 랜딩 규칙 (2026-08-25)
#
#    ★어드민에 '투자예정금액' 칸이 있는데 저장하는 곳이 없었다★ 폼은 값을 받아 텔레그램
#    으로 쏘기만 했고, 상담원 화면에서는 늘 '—' 라 "고객이 안 적었다" 로 읽혔다(§178).
#    랜딩에서 만든 규칙도 무료체험 페이지에 '보여주기만' 하고 신청서에는 담기지 않았다.
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialRuleContext:
    """신청서에 딸려 온 상담 맥락을 그대로, 그리고 검증해서 저장한다"""

    @staticmethod
    def _reg(client, payload):
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            return client.post("/api/v1/trial/register", json=payload)

    @staticmethod
    def _row(phone):
        """저장된 TrialRegistration 을 직접 읽는다(응답에는 안 실리는 값이다)."""
        import app.db.database as db_module
        from app.models.models import TrialRegistration
        db = db_module.SessionLocal()
        try:
            return db.query(TrialRegistration).filter(
                TrialRegistration.phone == phone).first()
        finally:
            db.close()

    def test_investment_amount_is_stored(self, client):
        """투자예정금액이 실제로 저장된다 — 어드민 칸이 늘 비어 있던 원인"""
        phone = "010-5555-0001"
        resp = self._reg(client, dict(VALID_REGISTER_PAYLOAD, phone=phone))
        assert resp.status_code == 200
        row = self._row(phone)
        assert row is not None
        assert row.investment_amount == "500만원"

    def test_rule_context_is_stored_as_json(self, client):
        """랜딩에서 확인까지 하고 온 맥락이 JSON 으로 남는다"""
        import json as _json
        phone = "010-5555-0002"
        resp = self._reg(client, dict(
            VALID_REGISTER_PAYLOAD, phone=phone,
            rule_asset="stock", rule_entry="rsi", rule_exec="split", rule_risk="both",
            rule_strict="tight", rule_market="005930", rule_market_name="삼성전자",
            rule_days=90, rule_hits=4, rule_scan=14, rule_from="scan",
        ))
        assert resp.status_code == 200
        ctx = _json.loads(self._row(phone).rule_context)
        assert ctx["entry"] == "rsi"
        assert ctx["market"] == "005930"
        assert ctx["market_name"] == "삼성전자"
        assert ctx["days"] == 90
        assert ctx["hits"] == 4
        assert ctx["scan"] == 14
        assert ctx["from"] == "scan"

    def test_no_rule_means_null_not_empty_object(self, client):
        """규칙 없이 바로 신청한 사람은 NULL — 빈 껍데기를 남기지 않는다(§178)"""
        phone = "010-5555-0003"
        assert self._reg(client, dict(VALID_REGISTER_PAYLOAD, phone=phone)).status_code == 200
        assert self._row(phone).rule_context is None

    def test_unknown_values_are_dropped_not_rejected(self, client):
        """화이트리스트 밖 값은 그 칸만 버린다 — 신청 자체를 막으면 본말전도다"""
        import json as _json
        phone = "010-5555-0004"
        resp = self._reg(client, dict(
            VALID_REGISTER_PAYLOAD, phone=phone,
            rule_asset="derivatives",      # 랜딩에 없는 값
            rule_entry="golden",           # 정상
            rule_market="'; DROP TABLE--", # 형태 불일치
            rule_days=1000,                # 랜딩이 쓰지 않는 기간
        ))
        assert resp.status_code == 200
        ctx = _json.loads(self._row(phone).rule_context)
        assert ctx == {"entry": "golden"}

    def test_market_name_is_length_capped_and_stripped(self, client):
        """이름은 랜딩이 준 표시용 문자열 — 꺾쇠를 걷어내고 길이를 자른다"""
        import json as _json
        phone = "010-5555-0005"
        self._reg(client, dict(
            VALID_REGISTER_PAYLOAD, phone=phone,
            rule_market="AAPL", rule_market_name="<b>" + ("가" * 40),
        ))
        name = _json.loads(self._row(phone).rule_context)["market_name"]
        assert "<" not in name and ">" not in name
        assert len(name) <= 20

    def test_market_name_without_market_is_not_stored(self, client):
        """종목코드가 없으면 이름만 따로 남기지 않는다(무엇의 이름인지 알 수 없다)"""
        import json as _json
        phone = "010-5555-0006"
        self._reg(client, dict(
            VALID_REGISTER_PAYLOAD, phone=phone,
            rule_entry="macd", rule_market_name="정체불명",
        ))
        ctx = _json.loads(self._row(phone).rule_context)
        assert "market_name" not in ctx

    def test_hits_zero_is_kept(self, client):
        """'한 번도 안 떴다' 는 사실이다 — 0 을 빈 값으로 취급해 버리면 안 된다"""
        import json as _json
        phone = "010-5555-0007"
        self._reg(client, dict(
            VALID_REGISTER_PAYLOAD, phone=phone,
            rule_entry="bollinger", rule_market="KRW-BTC", rule_days=365, rule_hits=0,
        ))
        ctx = _json.loads(self._row(phone).rule_context)
        assert ctx["hits"] == 0

    def test_rule_context_never_exceeds_column(self, client):
        """컬럼 길이(500)를 넘지 않는다 — 넘치면 저장 자체가 실패한다"""
        phone = "010-5555-0008"
        self._reg(client, dict(
            VALID_REGISTER_PAYLOAD, phone=phone,
            rule_asset="stock", rule_entry="rsi", rule_entry2="macd", rule_exec="split5",
            rule_risk="trailing", rule_strict="loose", rule_win=30,
            rule_market="ABCDEFGHIJKLMNOPUSDT", rule_market_name="가" * 20,
            rule_days=365, rule_hits=2000, rule_scan=200, rule_from="builder",
        ))
        assert len(self._row(phone).rule_context) <= 500

    def test_admin_list_exposes_rule_context(self, client):
        """상담원이 보는 목록에 실제로 실린다 — 저장만 하고 안 보이면 소용없다"""
        from app.api.routes.admin import TrialRegistrationOut
        assert "rule_context" in TrialRegistrationOut.model_fields
        assert "investment_amount" in TrialRegistrationOut.model_fields


# ══════════════════════════════════════════════════════════════════════════════
# 10. "무엇을 보고 신청했나" 집계 (2026-08-25)
#
#   신청마다 규칙을 저장하게 만들어 놓고도 모아 볼 방법이 없었다. 상담원은 한 건씩
#   볼 수 있지만 "요즘 어떤 조건을 보고 오는가" 는 아무도 답할 수 없었다.
# ══════════════════════════════════════════════════════════════════════════════

class TestTrialRuleSummary:

    @staticmethod
    def _admin_client(client):
        """어드민 인증을 우회한다 — 집계 로직만 본다(인증은 다른 테스트가 지킨다)."""
        from main import app
        from app.api.deps import get_current_admin
        from app.models.models import User as _U
        app.dependency_overrides[get_current_admin] = lambda: _U(id=1, username="admin",
                                                                 email="a@b.c", is_admin=True)
        return client

    @staticmethod
    def _reg(client, phone, **rule):
        with patch("app.api.routes.trial.send_trial_alert"), \
             patch("app.api.routes.trial.send_welcome_notification"):
            return client.post("/api/v1/trial/register",
                               json=dict(VALID_REGISTER_PAYLOAD, phone=phone, **rule))

    def test_no_rule_says_so_instead_of_empty_charts(self, client):
        """규칙을 담아 온 신청이 없으면 빈 그래프가 아니라 사유를 준다(§178)."""
        c = self._admin_client(client)
        assert self._reg(c, "010-6666-0001").status_code == 200
        body = c.get("/api/admin/trials/rule-summary", params={"days": 30}).json()
        assert body["total_trials"] == 1
        assert body["with_rule"] == 0
        assert "아직 없습니다" in body["reason"]
        assert body["by_entry"] == []

    def test_counts_by_entry_and_check_ratio(self, client):
        c = self._admin_client(client)
        self._reg(c, "010-6666-0011", rule_entry="rsi", rule_asset="coin", rule_from="builder")
        self._reg(c, "010-6666-0012", rule_entry="rsi", rule_asset="stock",
                  rule_market="005930", rule_market_name="삼성전자", rule_days=90,
                  rule_hits=3, rule_from="check", rule_bar="week", rule_strict="tight")
        self._reg(c, "010-6666-0013", rule_entry="macd", rule_market="KRW-BTC",
                  rule_days=365, rule_hits=8, rule_scan=14, rule_from="scan")
        body = c.get("/api/admin/trials/rule-summary", params={"days": 30}).json()

        assert body["with_rule"] == 3
        assert body["with_check"] == 2          # market 이 있는 신청만
        assert body["scan_count"] == 1
        assert body["avg_scan_markets"] == 14.0
        got = {x["value"]: x["count"] for x in body["by_entry"]}
        assert got["rsi"] == 2 and got["macd"] == 1
        froms = {x["value"]: x["count"] for x in body["by_from"]}
        assert froms == {"builder": 1, "check": 1, "scan": 1}
        assert body["reason"] == ""

    def test_market_name_comes_from_landing_not_invented(self, client):
        """이름은 랜딩이 보내 준 것만 쓴다 — 없으면 코드만 준다."""
        c = self._admin_client(client)
        self._reg(c, "010-6666-0021", rule_entry="golden", rule_market="005930",
                  rule_market_name="삼성전자")
        self._reg(c, "010-6666-0022", rule_entry="golden", rule_market="000660")
        body = c.get("/api/admin/trials/rule-summary", params={"days": 30}).json()
        by = {x["value"]: x for x in body["top_markets"]}
        assert by["005930"]["name"] == "삼성전자"
        assert by["000660"]["name"] is None

    def test_broken_context_is_skipped_not_counted(self, client):
        """깨진 값은 없는 것으로 — 억지로 세지 않는다."""
        import app.db.database as db_module
        from app.models.models import TrialRegistration as TR
        c = self._admin_client(client)
        self._reg(c, "010-6666-0031", rule_entry="rsi")
        db = db_module.SessionLocal()
        try:
            row = db.query(TR).filter(TR.phone == "010-6666-0031").first()
            row.rule_context = "{깨진 JSON"
            db.commit()
        finally:
            db.close()
        body = c.get("/api/admin/trials/rule-summary", params={"days": 30}).json()
        assert body["with_rule"] == 0
        assert body["total_trials"] == 1
