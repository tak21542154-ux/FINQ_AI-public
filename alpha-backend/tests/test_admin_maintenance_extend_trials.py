"""
test_admin_maintenance_extend_trials.py — POST /api/admin/maintenance/extend_all_trials

2026-09-07 회장님 지시: "무료체험 신청한 사람들은 9월말까지 무료체험 기간
전부 다 설정해줘." — 모든 trial 라이센스의 end_date 를 지정 날짜까지 일괄
연장하고, 만료로 자동 잠긴(status='expired') 계정만 되돌리는지 검증한다.

Mock 전략: in-memory SQLite(StaticPool) + dependency_overrides — 라이브 DB 없음.
"""
import os

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
import app.models.models  # noqa: F401 — 테이블 등록
from app.models.models import License, User
from main import app as fastapi_app

TEST_SERVER_TOKEN = "test-only-server-token-not-a-real-secret"
URL = "/api/admin/maintenance/extend_all_trials"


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


def _make_user_with_trial(db, *, status, is_active, suffix):
    u = User(
        username=f"trial_{suffix}",
        email=f"trial_{suffix}@t.local",
        hashed_password="x",
        full_name=f"체험 {suffix}",
        is_active=is_active,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    lic = License(
        user_id=u.id,
        license_key=f"TRIAL-{suffix}",
        type="trial",
        end_date=datetime.now(timezone.utc) - timedelta(days=1),
        status=status,
    )
    db.add(lic)
    db.commit()
    db.refresh(lic)
    return u, lic


class TestExtendAllTrials:
    def test_env_token_unset_fail_closed_503(self, client, monkeypatch):
        monkeypatch.delenv("ALPHA_ADMIN_SERVER_TOKEN", raising=False)
        res = client.post(URL, json={}, headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN})
        assert res.status_code == 503

    def test_missing_header_401(self, client, monkeypatch):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        res = client.post(URL, json={})
        assert res.status_code in (401, 403)

    def test_wrong_token_401(self, client, monkeypatch):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        res = client.post(URL, json={}, headers={"X-Admin-Server-Token": "wrong"})
        assert res.status_code in (401, 403)

    def test_bad_date_format_422(self, client, monkeypatch):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        res = client.post(
            URL, json={"until_date": "not-a-date"},
            headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN},
        )
        assert res.status_code == 422

    def test_dry_run_default_does_not_mutate(self, client, monkeypatch, db_session_factory):
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        db = db_session_factory()
        u, lic = _make_user_with_trial(db, status="expired", is_active=False, suffix="a")
        db.close()

        res = client.post(
            URL, json={"until_date": "2026-09-30"},
            headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["dry_run"] is True
        assert data["count"] == 1
        assert data["would_update"][0]["will_reactivate_account"] is True

        # 실제로 안 바뀌었는지 확인
        db2 = db_session_factory()
        lic2 = db2.query(License).filter(License.id == lic.id).first()
        assert lic2.status == "expired"  # dry_run 이라 그대로
        db2.close()

    def test_expired_trial_reactivated_and_extended(self, client, monkeypatch, db_session_factory):
        """★핵심★ 만료로 잠긴(status=expired, is_active=False) 체험 계정이
        end_date 연장과 함께 status='active' + is_active=True 로 되돌아온다."""
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        db = db_session_factory()
        u, lic = _make_user_with_trial(db, status="expired", is_active=False, suffix="b")
        user_id, lic_id = u.id, lic.id  # 세션 닫기 전에 값만 뽑아 둔다(닫으면 지연로딩 불가)
        db.close()

        res = client.post(
            URL, json={"until_date": "2026-09-30", "dry_run": False},
            headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["dry_run"] is False
        assert data["updated_count"] == 1
        assert data["reactivated_accounts"] == 1

        db2 = db_session_factory()
        lic2 = db2.query(License).filter(License.id == lic_id).first()
        user2 = db2.query(User).filter(User.id == user_id).first()
        assert lic2.status == "active"
        assert user2.is_active is True
        # ★DB 에는 UTC 로 들어간다★ 이 코드베이스는 end_date 를 UTC 로 쓰고,
        # 읽는 쪽(license_service.to_kst)은 tz 없는 값을 UTC 로 간주한다.
        # KST 2026-09-30 23:59:59 == UTC 2026-09-30 14:59:59 — 그걸 저장해야
        # 고객 화면에 만료일이 "2026-09-30" 으로 뜬다(23:59:59 를 그대로 박으면 10-01).
        from app.services.license_service import kst_datetime_str
        assert lic2.end_date.strftime("%Y-%m-%d %H:%M:%S").startswith("2026-09-30 14:59:59")
        assert kst_datetime_str(lic2.end_date) == "2026-09-30 23:59 KST"
        assert data["updated"][0]["new_end_date_kst"] == "2026-09-30 23:59 KST"
        db2.close()

    def test_cancelled_trial_extended_but_not_reactivated(self, client, monkeypatch, db_session_factory):
        """★고객·운영자가 명시적으로 취소한 것은 존중한다★ end_date 만 늘어나고
        status·계정 활성화는 건드리지 않는다(회장님이 스코프를 넓히면 다음 회차에)."""
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        db = db_session_factory()
        u, lic = _make_user_with_trial(db, status="cancelled", is_active=False, suffix="c")
        user_id, lic_id = u.id, lic.id
        db.close()

        res = client.post(
            URL, json={"until_date": "2026-09-30", "dry_run": False},
            headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["reactivated_accounts"] == 0

        db2 = db_session_factory()
        lic2 = db2.query(License).filter(License.id == lic_id).first()
        user2 = db2.query(User).filter(User.id == user_id).first()
        assert lic2.status == "cancelled"          # 안 건드림
        assert user2.is_active is False            # 안 건드림
        assert lic2.end_date is not None
        assert lic2.end_date.year == 2026 and lic2.end_date.month == 9 and lic2.end_date.day == 30
        db2.close()

    def test_non_trial_license_untouched(self, client, monkeypatch, db_session_factory):
        """type != 'trial' 인 라이센스(유료 플랜 등)는 대상이 아니다."""
        monkeypatch.setenv("ALPHA_ADMIN_SERVER_TOKEN", TEST_SERVER_TOKEN)
        db = db_session_factory()
        u = User(username="paid_x", email="paid_x@t.local", hashed_password="x",
                  full_name="유료", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        old_end = datetime.now(timezone.utc) + timedelta(days=10)
        lic = License(user_id=u.id, license_key="PAID-X", type="gold",
                       end_date=old_end, status="active")
        db.add(lic)
        db.commit()
        db.refresh(lic)
        lic_id = lic.id
        db.close()

        res = client.post(
            URL, json={"until_date": "2026-09-30", "dry_run": False},
            headers={"X-Admin-Server-Token": TEST_SERVER_TOKEN},
        )
        assert res.status_code == 200, res.text
        assert res.json()["updated_count"] == 0

        db2 = db_session_factory()
        lic2 = db2.query(License).filter(License.id == lic_id).first()
        end2 = lic2.end_date if lic2.end_date.tzinfo else lic2.end_date.replace(tzinfo=timezone.utc)
        assert end2.replace(microsecond=0) == old_end.replace(microsecond=0)
        db2.close()
