"""
test_d17_20_cafe24_local.py — D17/D20 Cafe24 로컬 파트 검증 (라이브 접근 없음)

D17 (수익 페이지 프록시 정합):
  - alpha_profit.php 가 호출하는 GET /api/admin/profit 이 공유키(CAFE24_API_KEY)로
    인증되고, PHP 가 그리는 스키마(member_rank/strategy_perf)를 반환하는지
  - 키 없음/틀린 키 → 401 (PHP 는 이때 DB 폴백)
  - 회원 이름 마스킹(실명 노출 금지)
  - alpha_profit.php 소스에 가짜 샘플/rand() 폴백이 없는지(§178 회귀 방지)
  - /api/admin/cafe24/* 는 CAFE24_API_KEY 미설정 시 503 (fail-closed)

D20 (가입 훅 로컬 시뮬):
  - crm_ingest_hook.php 가 보내는 것과 동일한 payload/헤더로
    POST /api/gnuboard/ingest/signup 을 TestClient 로 호출
  - 토큰 미설정 → 503, 헤더 없음/틀림 → 401 (fail-closed)
  - 올바른 X-Admin-Server-Token → User upsert + CustomerLifecycle + Touchpoint

Mock 전략: in-memory SQLite(StaticPool) + dependency_overrides — 라이브 DB/네트워크 없음.
"""
import os

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
import app.models.models  # noqa: F401 — 테이블 등록
import app.models.crm     # noqa: F401 — CRM 테이블 등록
from app.models.models import User, Account
from app.models.crm import CustomerLifecycle, CustomerTouchpoint
from main import app as fastapi_app

# 테스트 전용 더미 토큰/키 — 실제 시크릿 아님
TEST_SERVER_TOKEN = "test-only-server-token-not-a-real-secret"
TEST_SHARED_KEY = "test-only-cafe24-shared-key-not-real"

REPO_ROOT = Path(__file__).resolve().parents[2]  # FINQ_AI/
PHP_PROFIT = REPO_ROOT / "_homepage_cafe24" / "adm" / "alpha_profit.php"
PHP_HOOK = REPO_ROOT / "_homepage_cafe24" / "hooks" / "crm_ingest_hook.php"


@pytest.fixture()
def db_session_factory():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    yield TestingSessionLocal
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture()
def client(db_session_factory):
    def override_get_db():
        db = db_session_factory()
        try:
            yield db
        finally:
            db.close()

    fastapi_app.dependency_overrides[get_db] = override_get_db
    with TestClient(fastapi_app, raise_server_exceptions=False) as c:
        yield c
    fastapi_app.dependency_overrides.clear()


def _hook_payload(**over):
    """crm_ingest_hook.php 가 전송하는 것과 동일한 JSON body."""
    body = {
        "mb_id": "gnutester",
        "email": "gnutester@example.com",
        "full_name": "홍길동",
        "event": "signup",
    }
    body.update(over)
    return body


# ============================================================================
# D20 — 가입 훅 로컬 시뮬 (POST /api/gnuboard/ingest/signup)
# ============================================================================

class TestD20SignupIngest:
    URL = "/api/gnuboard/ingest/signup"

    def test_env_token_unset_fail_closed_503(self, client, monkeypatch):
        """ALPHA_ADMIN_SERVER_TOKEN 미설정 → 무인증 허용이 아니라 503 거부."""
        monkeypatch.delenv("ALPHA_ADMIN_SERVER_TOKEN", raising=False)
        res = client.post(
            self.URL, json=_hook_payload(),
            headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN},
        )
        assert res.status_code == 503

    def test_missing_header_401(self, client, monkeypatch):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        res = client.post(self.URL, json=_hook_payload())
        assert res.status_code in (401, 403)

    def test_wrong_token_401(self, client, monkeypatch):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        res = client.post(
            self.URL, json=_hook_payload(),
            headers={"X-Admin-Server-Token": "wrong-token"},
        )
        assert res.status_code in (401, 403)

    def test_valid_token_creates_user_and_crm(self, client, monkeypatch, db_session_factory):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        res = client.post(
            self.URL, json=_hook_payload(),
            headers={
                "X-Admin-Server-Token": TEST_SERVER_TOKEN,
                "Content-Type": "application/json",
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["ok"] is True
        assert data["created"] is True
        assert data["crm"] == "synced"

        db = db_session_factory()
        try:
            user = db.query(User).filter(User.email == "gnutester@example.com").first()
            assert user is not None
            assert user.username == "gnutester"
            assert user.is_admin is False

            lc = db.query(CustomerLifecycle).filter(
                CustomerLifecycle.user_id == user.id
            ).first()
            assert lc is not None
            assert lc.current_stage == "lead"  # License/Trial 없음 → LEAD

            tp = db.query(CustomerTouchpoint).filter(
                CustomerTouchpoint.user_id == user.id
            ).first()
            assert tp is not None
            assert "signup" in tp.content
            assert tp.created_by == "gnuboard_ingest"
        finally:
            db.close()

    def test_valid_token_idempotent_upsert(self, client, monkeypatch, db_session_factory):
        """같은 회원 재전송(예: 문의 이벤트) → 중복 User 생성 없음."""
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        headers = {"X-Admin-Server-Token": TEST_SERVER_TOKEN}

        r1 = client.post(self.URL, json=_hook_payload(), headers=headers)
        r2 = client.post(self.URL, json=_hook_payload(event="inquiry"), headers=headers)
        assert r1.status_code == 200 and r2.status_code == 200
        assert r1.json()["created"] is True
        assert r2.json()["created"] is False
        assert r1.json()["user_id"] == r2.json()["user_id"]

        db = db_session_factory()
        try:
            cnt = db.query(User).filter(User.email == "gnutester@example.com").count()
            assert cnt == 1
        finally:
            db.close()


# ============================================================================
# D17 — 수익 페이지 프록시 정합 (GET /api/admin/profit)
# ============================================================================

class TestD17ProfitEndpoint:
    URL = "/api/admin/profit"

    def _seed_member_with_account(self, db_session_factory):
        db = db_session_factory()
        try:
            user = User(
                username="cafetester",
                email="cafetester@example.com",
                full_name="카페회원",
                hashed_password="x" * 20,
                is_active=True,
                is_admin=False,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            acc = Account(
                user_id=user.id,
                account_number="TEST-0001",
                invested_amount=1_000_000.0,
                total_profit=0.0,
                total_profit_rate=0.0,
            )
            db.add(acc)
            db.commit()
            return user.id
        finally:
            db.close()

    def test_no_key_no_jwt_401(self, client, monkeypatch):
        """공유키/어드민 JWT 둘 다 없으면 401 → PHP 는 DB 폴백."""
        monkeypatch.setenv("CAFE24_API_KEY", TEST_SHARED_KEY)
        res = client.get(self.URL)
        assert res.status_code == 401

    def test_wrong_key_401(self, client, monkeypatch):
        monkeypatch.setenv("CAFE24_API_KEY", TEST_SHARED_KEY)
        res = client.get(self.URL, params={"key": "wrong-key"})
        assert res.status_code == 401

    def test_key_unset_key_supplied_401(self, client, monkeypatch):
        """백엔드 CAFE24_API_KEY 미설정이면 공유키 경로는 항상 거부(fail-closed)."""
        monkeypatch.delenv("CAFE24_API_KEY", raising=False)
        res = client.get(self.URL, params={"key": TEST_SHARED_KEY})
        assert res.status_code == 401

    def test_shared_key_returns_php_schema(self, client, monkeypatch, db_session_factory):
        """alpha_profit.php 가 그리는 스키마(member_rank/strategy_perf)와 정합."""
        monkeypatch.setenv("CAFE24_API_KEY", TEST_SHARED_KEY)
        self._seed_member_with_account(db_session_factory)

        res = client.get(self.URL, params={"key": TEST_SHARED_KEY})
        assert res.status_code == 200, res.text
        data = res.json()

        # PHP 가 읽는 최상위 키
        assert "member_rank" in data
        assert "strategy_perf" in data
        assert "summary" in data
        assert isinstance(data["member_rank"], list)
        assert isinstance(data["strategy_perf"], list)

        # member_rank 항목 필드 = PHP 렌더링 필드(rank/name/total_profit/roi/win_rate/trades)
        assert len(data["member_rank"]) >= 1
        row = data["member_rank"][0]
        for field in ("rank", "name", "total_profit", "roi", "win_rate", "trades"):
            assert field in row, f"member_rank 에 {field} 없음 — PHP 렌더링 깨짐"

        # 실명 마스킹 — PHP 가 그리는 member_rank 에 회원 실계정명 노출 금지
        # (members 배열은 어드민 SPA 전용 — PHP 는 렌더링하지 않음)
        assert row["name"] == "c**"
        import json as _json
        assert "cafetester" not in _json.dumps(data["member_rank"])

    def test_strategy_perf_fields_when_present(self, client, monkeypatch, db_session_factory):
        """strategy_perf 항목이 있으면 PHP 필드(strategy/roi/win_rate/max_dd/sharpe) 보유."""
        monkeypatch.setenv("CAFE24_API_KEY", TEST_SHARED_KEY)
        res = client.get(self.URL, params={"key": TEST_SHARED_KEY})
        assert res.status_code == 200
        for s in res.json()["strategy_perf"]:
            for field in ("strategy", "roi", "win_rate", "max_dd", "sharpe"):
                assert field in s


class TestD17Cafe24ProxyFailClosed:
    def test_cafe24_members_503_without_key(self, client, monkeypatch):
        """CAFE24_API_KEY 미설정 → 프록시는 503 (하드코딩 폴백 없음)."""
        from app.api.deps import get_current_admin

        monkeypatch.delenv("CAFE24_API_KEY", raising=False)
        fastapi_app.dependency_overrides[get_current_admin] = lambda: User(
            id=999, username="admintest", email="a@a.com",
            hashed_password="x", is_active=True, is_admin=True,
        )
        try:
            res = client.get("/api/admin/cafe24/members")
            assert res.status_code == 503
        finally:
            fastapi_app.dependency_overrides.pop(get_current_admin, None)


# ============================================================================
# D17/D20 — PHP 소스 정적 정합 (계약 고정)
# ============================================================================

class TestPhpContract:
    def test_profit_php_calls_backend_profit_endpoint(self):
        src = PHP_PROFIT.read_text(encoding="utf-8")
        assert "/api/admin/profit" in src
        # PHP 가 API 응답에서 읽는 키 = 백엔드 반환 키
        assert "member_rank" in src
        assert "strategy_perf" in src
        assert "monthly_sales" in src  # 백엔드 미제공 → cafe24 alpha_payment DB 폴백(정본)

    def test_profit_php_no_fake_sample_data(self):
        """§178 회귀 방지 — 가짜 수익 샘플/rand() 폴백이 다시 들어오면 실패."""
        src = PHP_PROFIT.read_text(encoding="utf-8")
        assert "rand(-" not in src, "rand() 가짜 PnL 폴백 금지(§178)"
        assert "8420000" not in src, "하드코딩 샘플 수익 금지(§178)"
        assert "12600000" not in src, "하드코딩 샘플 매출 금지(§178)"

    def test_hook_php_matches_ingest_route(self):
        src = PHP_HOOK.read_text(encoding="utf-8")
        assert "/api/gnuboard/ingest/signup" in src
        assert "X-Admin-Server-Token" in src
        # 전송 payload 키 = SignupIn 필드
        for key in ("mb_id", "email", "full_name", "event"):
            assert f"'{key}'" in src
        # 실패해도 가입 흐름을 막지 않는 설계(리턴만 false)
        assert "return false" in src
