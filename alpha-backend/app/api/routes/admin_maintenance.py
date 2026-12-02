"""admin_maintenance.py — 데이터 위생 유지보수 (서버토큰 보호, 2026-07, Fable5)

용도: 프로덕션 CRM/User 의 테스트·허수 데이터 감사(읽기)와 지정 삭제(명시 id).
인증: X-Admin-Server-Token == ALPHA_ADMIN_SERVER_TOKEN (미설정 시 fail-closed 503).
안전장치:
  - audit 는 읽기전용.
  - purge 는 명시된 user_id 리스트만 삭제(와일드카드/전량삭제 없음).
  - 관리자(is_admin) 계정은 절대 삭제하지 않음(가드).
  - 삭제 전 대상 미리보기(dry_run 기본 True).
"""
from __future__ import annotations

import os
import secrets as _secrets
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.models import License, User
from app.services.license_service import kst_datetime_str
from app.services.trial_bulk_extend import InvalidUntilDate, bulk_extend_trials

router = APIRouter(prefix="/api/admin/maintenance", tags=["유지보수(서버토큰)"])

# license_service.py 와 같은 KST 상수 — 만료일은 고객의 달력(KST)으로 말한다.
KST = timezone(timedelta(hours=9))

# 테스트/허수로 간주할 이메일 패턴 (감사 표시용)
TEST_EMAIL_HINTS = ("@alphakai.test", "@example.", "test@", "@test.", "dummy", "sample", "@x.invalid")


def _verify_server_token(x_admin_server_token: Optional[str] = Header(default=None)) -> None:
    expected = os.getenv("ALPHA_ADMIN_SERVER_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="유지보수 비활성 — ALPHA_ADMIN_SERVER_TOKEN 미설정")
    if not x_admin_server_token or not _secrets.compare_digest(x_admin_server_token, expected):
        raise HTTPException(status_code=401, detail="유효하지 않은 서버 토큰")


def _looks_test(email: Optional[str], username: Optional[str]) -> bool:
    s = f"{email or ''} {username or ''}".lower()
    return any(h in s for h in TEST_EMAIL_HINTS)


@router.get("/audit", summary="데이터 감사(읽기전용) — 테스트/허수 후보 식별")
def audit(
    db: Session = Depends(get_db),
    _=Depends(_verify_server_token),
):
    total_users = db.query(User).count()
    admins = db.query(User).filter(User.is_admin == True).count()  # noqa: E712
    # 테스트/허수 후보
    hint_filters = [User.email.ilike(f"%{h}%") for h in TEST_EMAIL_HINTS] + \
                   [User.username.ilike(f"%{h}%") for h in TEST_EMAIL_HINTS]
    suspects = db.query(User).filter(or_(*hint_filters)).order_by(User.id).all()
    # 라이프사이클 단계 분포
    stage_dist = {}
    try:
        from app.models.crm import CustomerLifecycle
        for lc in db.query(CustomerLifecycle).all():
            stage_dist[lc.current_stage] = stage_dist.get(lc.current_stage, 0) + 1
    except Exception:
        stage_dist = {"_error": "lifecycle 조회 실패"}
    # 전체 사용자 + lifecycle 지표 (허수 판별용) — 소규모 전제
    from app.models.crm import CustomerLifecycle as _LC
    lc_map = {lc.user_id: lc for lc in db.query(_LC).all()}
    all_users = []
    for u in db.query(User).order_by(User.id).all():
        lc = lc_map.get(u.id)
        all_users.append({
            "id": u.id, "username": u.username, "email": u.email,
            "full_name": getattr(u, "full_name", None), "is_admin": bool(u.is_admin),
            "created_at": str(getattr(u, "created_at", ""))[:19],
            "stage": getattr(lc, "current_stage", None) if lc else None,
            "total_paid": getattr(lc, "total_paid", 0) if lc else 0,
            "total_orders": getattr(lc, "total_orders", 0) if lc else 0,
            "last_login_at": str(getattr(u, "last_login_at", "") or "")[:19],
        })

    return {
        "ok": True,
        "total_users": total_users,
        "admin_users": admins,
        "lifecycle_stage_distribution": stage_dist,
        "all_users": all_users,
        "test_suspect_count": len(suspects),
        "test_suspects": [
            {
                "id": u.id, "username": u.username, "email": u.email,
                "full_name": getattr(u, "full_name", None),
                "is_admin": bool(u.is_admin),
                "created_at": str(getattr(u, "created_at", "")),
            }
            for u in suspects
        ],
    }


class PurgeRequest(BaseModel):
    user_ids: List[int]
    dry_run: bool = True  # 기본 미리보기. 실제 삭제하려면 False 명시.


@router.post("/purge_users", summary="지정 user_id 삭제(라이프사이클·터치포인트 포함)")
def purge_users(
    body: PurgeRequest,
    db: Session = Depends(get_db),
    _=Depends(_verify_server_token),
):
    if not body.user_ids:
        raise HTTPException(status_code=422, detail="user_ids 가 비어 있습니다.")
    if len(body.user_ids) > 100:
        raise HTTPException(status_code=422, detail="한 번에 최대 100건까지만 삭제 가능합니다.")

    users = db.query(User).filter(User.id.in_(body.user_ids)).all()
    found = {u.id: u for u in users}
    targets, skipped = [], []
    for uid in body.user_ids:
        u = found.get(uid)
        if not u:
            skipped.append({"id": uid, "reason": "not_found"})
        elif bool(u.is_admin):
            skipped.append({"id": uid, "reason": "admin_protected"})
        else:
            targets.append(u)

    preview = [{"id": u.id, "username": u.username, "email": u.email} for u in targets]

    if body.dry_run:
        return {"ok": True, "dry_run": True, "would_delete": preview, "skipped": skipped}

    # 실제 삭제 — 대상 uid 를 참조하는 모든 테이블의 연관 레코드 먼저 제거(제네릭 캐스케이드)
    ids = [u.id for u in targets]
    cascade_counts: dict = {}
    if ids:
        from app.db.database import Base
        for mapper in list(Base.registry.mappers):
            cls = mapper.class_
            tablename = getattr(cls, "__tablename__", None)
            if tablename == "users":
                continue  # 사용자 본체는 마지막에 삭제
            for col in mapper.columns:
                if any(fk.column.table.name == "users" for fk in col.foreign_keys):
                    # SAVEPOINT 격리 — 미마이그레이션 테이블 등에서 실패해도 트랜잭션 오염 방지
                    try:
                        with db.begin_nested():
                            n = db.query(cls).filter(col.in_(ids)).delete(synchronize_session=False)
                        if n:
                            cascade_counts[f"{tablename}.{col.key}"] = cascade_counts.get(f"{tablename}.{col.key}", 0) + n
                    except Exception as e:  # noqa: BLE001
                        cascade_counts[f"{tablename}.{col.key}"] = f"skip:{type(e).__name__}"
    try:
        # 벌크 삭제 — ORM 관계 캐스케이드(PK blank-out) 우회
        db.query(User).filter(User.id.in_(ids)).delete(synchronize_session=False)
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        return {"ok": False, "error": str(e)[:600], "cascade_deleted": cascade_counts, "skipped": skipped}
    return {
        "ok": True, "dry_run": False,
        "deleted_users": preview,
        "cascade_deleted": cascade_counts,
        "skipped": skipped,
    }


class ExtendTrialsRequest(BaseModel):
    # ISO 날짜(YYYY-MM-DD) — 이 날짜의 23:59:59 KST 까지 연장. 회장님 지시(2026-09-07):
    # "무료체험 신청한 사람들은 9월말까지 무료체험 기간 전부 다 설정해줘".
    until_date: str = "2026-09-30"
    dry_run: bool = True  # 기본 미리보기. 실제 반영하려면 False 명시.


@router.post("/extend_all_trials", summary="모든 체험 라이센스를 지정 날짜까지 일괄 연장")
def extend_all_trials(
    body: ExtendTrialsRequest,
    db: Session = Depends(get_db),
    _=Depends(_verify_server_token),
):
    """무료체험 신청자 전원의 `License(type='trial')` end_date 를 지정 날짜(KST 자정
    직전)까지 일괄로 늘린다.

    ★end_date 는 상태와 무관하게 전원 갱신한다★ 신청한 사람 전부(active·expired·
    cancelled·locked 가리지 않음) — "전부 다"라는 지시를 그대로 따른다.

    ★status·계정 잠금은 '만료로 잠긴 것'만 되돌린다★ `lock_expired_accounts()`
    (license_service.py)가 만료 시 `License.status='expired'` + `User.is_active=False`
    로 잠그고 실행 중 예약매매/인스턴스를 정지시킨다(§6 실주문 차단). 그중 'expired'
    (시간이 지나 자동으로 잠긴 것)만 `status='active'` + `is_active=True` 로 되돌려
    로그인·이용이 다시 가능하게 한다. 'cancelled'(고객 또는 운영자가 직접 취소한 것)는
    그 결정을 존중해 상태를 건드리지 않는다 — end_date 만 늘어나 있으니, 나중에
    수동으로 다시 활성화하면 새 만료일이 바로 적용된다. 정지된 예약매매/인스턴스는
    자동으로 다시 켜지 않는다(트레이딩 재개는 사용자 의사가 필요한 별개의 결정).
    """
    # 규칙은 `services/trial_bulk_extend.py` 한 곳에 있다 — 서버토큰 경로와
    # 어드민 화면 경로(`POST /api/v1/trial/extend_all`)가 같은 함수를 쓴다.
    try:
        return bulk_extend_trials(db, body.until_date, body.dry_run)
    except InvalidUntilDate:
        raise HTTPException(status_code=422, detail="until_date 형식이 올바르지 않습니다(YYYY-MM-DD).")
