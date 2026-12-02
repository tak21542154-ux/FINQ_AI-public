"""
test_trial_extend_all_admin.py — POST /api/v1/trial/extend_all (관리자 JWT)

어드민 화면의 「체험 일괄 연장」 버튼이 부르는 경로다. 같은 일을 하는
`/api/admin/maintenance/extend_all_trials` 는 서버토큰을 요구해 브라우저에서
부를 수 없다. 두 경로가 **같은 규칙**(services/trial_bulk_extend.py)을 쓰는지,
그리고 관리자가 아니면 못 부르는지 검증한다.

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

from app.api.deps import get_current_admin
from app.db.database import Base, get_db
import app.models.models  # noqa: F401 — 테이블 등록
from app.models.models import License, User
from main import app as fastapi_app

URL = "/api/v1/trial/extend_all"

#: ★하드코딩 날짜가 부패했다(2026-10-10)★ 이 시험은 "2026-09-30" 을 **고정 문자열**로
#:   박아 두고 `until_date` 로 보냈다. 작성 시점(9월 이전)에는 미래였지만, 실행 시각이
#:   그 날을 지나는 순간 "연장된 날짜가 지금보다 미래인가" 를 재는 단언이 그대로
#:   거짓이 된다 — 코드는 정확히 시킨 대로(그 날짜로) 연장했을 뿐이다. 실행 시각
#:   기준 상대 날짜로 바꿔 다시는 부패하지 않게 한다.
def _future_until_date(days: int = 30) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")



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
def raw_client(db_session_factory):
    """인증 override 없음 — 실제 관리자 의존성이 걸린 상태."""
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


@pytest.fixture()
def client(raw_client, db_session_factory):
    """관리자로 로그인한 상태."""
    db = db_session_factory()
    admin = User(username="admin_x", email="admin_x@t.local", hashed_password="x",
                 full_name="관리자", is_active=True, is_admin=True)
    db.add(admin)
    db.commit()
    db.refresh(admin)
    db.close()
    fastapi_app.dependency_overrides[get_current_admin] = lambda: admin
    yield raw_client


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


class TestTrialExtendAllAdmin:
    def test_requires_auth(self, raw_client):
        """★관리자가 아니면 못 부른다★ 토큰 없이 부르면 401/403."""
        # ★본문도 유효하게 보낸다★ until_date 가 필수값이 된 뒤로, 본문이 비면
        #   인증보다 먼저 422 가 날 수 있다 — 이 시험이 재려는 건 인증 거부다.
        res = raw_client.post(URL, json={"until_date": _future_until_date()})
        assert res.status_code in (401, 403), res.text

    def test_bad_date_format_422(self, client):
        res = client.post(URL, json={"until_date": "9월말"})
        assert res.status_code == 422

    def test_until_date_생략하면_422(self, client):
        """★하드코딩 기본값이 부패했던 자리★(2026-10-10) `until_date` 없이 부르면
        예전엔 고정 날짜("2026-09-30")로 조용히 전원 연장을 시도했다. 이제는
        필수값이라 사람이 날짜를 실제로 골라야만 움직인다."""
        res = client.post(URL, json={"dry_run": True})
        assert res.status_code == 422, res.text

    def test_dry_run_is_default_and_does_not_mutate(self, client, db_session_factory):
        """★기본은 반영하지 않는다★ 버튼을 잘못 눌러도 DB 는 그대로여야 한다."""
        db = db_session_factory()
        _, lic = _make_user_with_trial(db, status="expired", is_active=False, suffix="a")
        lic_id = lic.id
        db.close()

        # until_date 는 이제 필수값이다 — dry_run 만 미지정(기본 True)으로 둔다.
        res = client.post(URL, json={"until_date": _future_until_date()})
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["ok"] is True
        assert data["dry_run"] is True
        assert data["count"] == 1
        row = data["would_update"][0]
        assert row["will_reactivate_account"] is True
        # 운영자가 자기 시계로 읽지 않게 KST 표기가 실려 온다
        assert row["new_end_date_kst"].endswith("KST")

        db2 = db_session_factory()
        assert db2.query(License).filter(License.id == lic_id).first().status == "expired"
        db2.close()

    def test_apply_extends_and_reactivates_only_expired(self, client, db_session_factory):
        """만료로 잠긴 것만 되살리고, 직접 취소한 것은 만료일만 늘린다."""
        db = db_session_factory()
        u_exp, lic_exp = _make_user_with_trial(db, status="expired", is_active=False, suffix="b")
        u_can, lic_can = _make_user_with_trial(db, status="cancelled", is_active=False, suffix="c")
        exp_ids = (u_exp.id, lic_exp.id)
        can_ids = (u_can.id, lic_can.id)
        db.close()

        until_date = _future_until_date()
        res = client.post(URL, json={"until_date": until_date, "dry_run": False})
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["ok"] is True and data["dry_run"] is False
        assert data["updated_count"] == 2
        assert data["reactivated_accounts"] == 1

        db2 = db_session_factory()
        lic_e = db2.query(License).filter(License.id == exp_ids[1]).first()
        user_e = db2.query(User).filter(User.id == exp_ids[0]).first()
        assert lic_e.status == "active" and user_e.is_active is True
        # 만료일이 실제로 밀렸다 — 실행 시각 기준 미래 날짜로 보냈으니 항상 미래다.
        assert lic_e.end_date > datetime.now(timezone.utc).replace(tzinfo=None)

        lic_c = db2.query(License).filter(License.id == can_ids[1]).first()
        user_c = db2.query(User).filter(User.id == can_ids[0]).first()
        assert lic_c.status == "cancelled"   # 사람의 결정을 뒤집지 않는다
        assert user_c.is_active is False
        assert lic_c.end_date > datetime.now(timezone.utc).replace(tzinfo=None)
        db2.close()

    def test_non_trial_license_untouched(self, client, db_session_factory):
        """유료 라이센스는 건드리지 않는다 — 체험 연장이 과금 상품을 늘리면 안 된다."""
        db = db_session_factory()
        u = User(username="paid_1", email="paid_1@t.local", hashed_password="x",
                 is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        paid_end = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=5)
        lic = License(user_id=u.id, license_key="PAID-1", type="starter",
                      end_date=paid_end, status="active")
        db.add(lic)
        db.commit()
        db.refresh(lic)
        lic_id = lic.id
        db.close()

        res = client.post(URL, json={"until_date": "2026-09-30", "dry_run": False})
        assert res.status_code == 200, res.text
        assert res.json()["updated_count"] == 0

        db2 = db_session_factory()
        assert db2.query(License).filter(License.id == lic_id).first().end_date == paid_end
        db2.close()
