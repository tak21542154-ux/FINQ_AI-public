"""어드민 회원 관리 API"""
import json
import logging
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import List, Optional
from datetime import datetime, timedelta, timezone

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.core.security import get_password_hash
from app.models.models import User, License, TrialRegistration, UserSettings
from app.services.license_service import create_license, stop_user_trading
from pydantic import BaseModel

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/members", tags=["어드민-회원관리"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class MemberDetail(BaseModel):
    id: int
    username: str
    email: str
    full_name: Optional[str]
    is_active: bool
    is_admin: bool
    created_at: datetime
    license_type: Optional[str] = None
    license_status: Optional[str] = None
    license_end_date: Optional[datetime] = None

    class Config:
        from_attributes = True


class MemberListResponse(BaseModel):
    items: List[MemberDetail]
    total: int
    page: int
    page_size: int
    total_pages: int


class MemberStatusUpdate(BaseModel):
    status: str  # "active" | "inactive" | "locked"


class MemberStats(BaseModel):
    total_members: int
    active_members: int
    trial_members: int
    subscribed_members: int
    trial_to_sub_rate: float  # 구독 전환율 (%)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _enrich_member(user: User, db: Session) -> MemberDetail:
    lic = (
        db.query(License)
        .filter(License.user_id == user.id)
        .order_by(License.created_at.desc())
        .first()
    )
    return MemberDetail(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        is_admin=user.is_admin,
        created_at=user.created_at,
        license_type=lic.type if lic else None,
        license_status=lic.status if lic else None,
        license_end_date=lic.end_date if lic else None,
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/stats", response_model=MemberStats, summary="회원 통계")
def get_member_stats(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    total = db.query(User).filter(User.is_admin == False).count()
    active = db.query(User).filter(User.is_admin == False, User.is_active == True).count()

    trial_users = (
        db.query(License)
        .filter(License.type == "trial", License.status == "active")
        .count()
    )
    subscribed_users = (
        db.query(License)
        .filter(License.type.in_(["starter", "pro", "vip"]), License.status == "active")
        .count()
    )

    trial_total = db.query(License).filter(License.type == "trial").count()
    rate = round((subscribed_users / trial_total * 100), 1) if trial_total > 0 else 0.0

    return MemberStats(
        total_members=total,
        active_members=active,
        trial_members=trial_users,
        subscribed_members=subscribed_users,
        trial_to_sub_rate=rate,
    )


@router.get("", response_model=MemberListResponse, summary="회원 목록 (검색/필터/페이지네이션)")
def list_members(
    q: Optional[str] = Query(None, description="검색어 (이름/이메일/아이디)"),
    status: Optional[str] = Query(None, description="active | inactive"),
    license_type: Optional[str] = Query(None, description="trial | starter | pro | vip"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User).filter(User.is_admin == False)

    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(User.username.ilike(like), User.email.ilike(like), User.full_name.ilike(like))
        )

    if status == "active":
        query = query.filter(User.is_active == True)
    elif status == "inactive":
        query = query.filter(User.is_active == False)

    # license_type 필터: License 조인
    if license_type:
        query = query.join(License, License.user_id == User.id).filter(License.type == license_type)

    total = query.count()
    users = query.order_by(User.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    items = [_enrich_member(u, db) for u in users]
    total_pages = (total + page_size - 1) // page_size

    return MemberListResponse(items=items, total=total, page=page, page_size=page_size, total_pages=total_pages)


@router.get("/{member_id}", response_model=MemberDetail, summary="회원 상세")
def get_member_detail(
    member_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == member_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="회원을 찾을 수 없습니다.")
    return _enrich_member(user, db)


@router.put("/{member_id}/status", summary="회원 상태 변경 (활성/비활성/잠금)")
def update_member_status(
    member_id: int,
    body: MemberStatusUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == member_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="회원을 찾을 수 없습니다.")

    halt: dict = {}
    if body.status == "active":
        user.is_active = True
    elif body.status in ("inactive", "locked"):
        user.is_active = False
        # locked → 라이센스도 잠금
        if body.status == "locked":
            lic = db.query(License).filter(License.user_id == member_id).first()
            if lic:
                lic.status = "locked"
        # ★정지/잠금은 매매도 같이 끊어야 한다★ (2026-09-06 조각 ⓞ-1ᵃ 실측)
        #   여기는 `user.is_active` 만 껐다. 그런데 인스턴스 매매 엔진은
        #   `instance_manager._runtime[id]` 의 asyncio task 로 따로 돌며
        #   `User.is_active` 도 `TradingInstance.status` 도 **한 번도 읽지 않는다**.
        #   그래서 어드민이 미납·부정사용 회원을 「비활성」·「잠금」으로 바꿔도
        #   그 계정의 실계좌에서는 주문이 계속 나갔다(§178 — 어드민 화면은
        #   '정지됨' 인데 사실이 아니다). 만료 잠금과 **같은 함수**를 쓴다 —
        #   정지 사유에 따라 매매가 끊기고 안 끊기고 갈리면 안 된다.
        #   이 엔드포인트는 동기 `def` 라 FastAPI 스레드풀(=이벤트 루프 밖)에서
        #   돈다. `stop_user_trading` 이 그 자리를 가정하고 만들어져 있다.
        try:
            halt = stop_user_trading(db, member_id)
        except Exception as exc:  # noqa: BLE001
            # 매매를 못 끊었다고 상태 변경까지 되돌리지는 않는다(정지는 되는 편이
            # 낫다). 대신 **숨기지 않고** 응답과 로그에 남긴다.
            logger.error("[admin-members] uid=%s 매매 정지 실패: %s", member_id, exc)
            halt = {"error": str(exc)}
    else:
        raise HTTPException(status_code=400, detail="status는 active | inactive | locked 중 하나여야 합니다.")

    db.commit()

    resp = {"message": f"회원 상태가 '{body.status}'(으)로 변경되었습니다.", "user_id": member_id}
    if body.status in ("inactive", "locked"):
        # ★일어난 일만 돌려준다(§178)★ 못 끊은 엔진이 있으면 운영자가 알아야
        #   한다 — 그 계정은 지금도 실계좌에서 주문을 내고 있을 수 있다.
        # ★인스턴스 엔진과 코인 봇은 따로 돈다★ (2026-09-06 조각 ⓞ-2) 봇이 살아
        #   있으면 회원은 정지됐어도 실자금 주문이 계속 나간다 — 「끊었다」가 아니다.
        failed = (int(halt.get("runtimes_failed", 0) or 0)
                  + int(halt.get("snipers_failed", 0) or 0))
        errored = "error" in halt
        resp["trading_halted"] = (not errored) and failed == 0
        resp["trading"] = halt
        if errored or failed:
            resp["warning"] = (
                "회원은 정지됐지만 매매 엔진을 끊지 못했습니다. "
                "해당 계정에서 주문이 계속 나갈 수 있습니다 — 인스턴스를 직접 확인하세요."
            )
            logger.error(
                "[admin-members] ★정지된 회원 uid=%s 의 매매 엔진을 끊지 못했다 — "
                "실주문이 계속 나갈 수 있다★ %s", member_id, halt,
            )
    return resp


# ── 비밀번호 강제 재설정(관리자) ────────────────────────────────────────────────
# 무료체험 가입은 이메일을 실제로 받지 않으므로(자동생성 fake 이메일) 셀프 이메일
# 재설정이 성립하지 않는다. 대신 관리자(회장님)가 어드민에서 임시 비번을 발급한다.
# 발급된 임시 비번은 이 응답에서 딱 한 번만 노출되며, 로그인 후 변경을 안내한다.

class PasswordResetResult(BaseModel):
    message: str
    user_id: int
    username: str
    temp_password: str


def _gen_temp_password(length: int = 12) -> str:
    """읽고 입력하기 쉬운 임시 비번(혼동문자 0/O/1/l/I 제외)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


@router.post(
    "/{member_id}/reset-password",
    response_model=PasswordResetResult,
    summary="회원 비밀번호 강제 재설정(관리자) — 임시 비번 발급",
)
def admin_reset_password(
    member_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == member_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="회원을 찾을 수 없습니다.")

    temp = _gen_temp_password()
    user.hashed_password = get_password_hash(temp)
    # 잠긴 계정도 관리자 리셋 시 다시 로그인 가능하도록 활성화 + 로그인 실패 잠금 해제
    #   (locked_until 이 미래면 임시비번으로도 로그인이 429 로 막히므로 반드시 해제)
    user.is_active = True
    user.login_fail_count = 0
    user.locked_until = None
    # 진행 중이던 셀프 재설정 코드/휴대폰 카운터가 있으면 무효화
    if hasattr(user, "reset_code_hash"):
        user.reset_code_hash = None
        user.reset_code_expires = None
        user.reset_attempts = 0
    if hasattr(user, "phone_reset_attempts"):
        user.phone_reset_attempts = 0
        user.phone_reset_locked_until = None
    # 토큰버전 증가 → 기존에 발급된 access/refresh 토큰 전부 폐기(탈취 세션 축출)
    if hasattr(user, "token_version"):
        user.token_version = int(user.token_version or 0) + 1
    db.commit()

    logger.info(
        "[admin-reset-password] admin=%s 가 user=%s(id=%s) 비번 재설정",
        getattr(admin, "username", "?"), user.username, user.id,
    )
    return PasswordResetResult(
        message="임시 비밀번호가 발급되었습니다. 로그인 후 반드시 변경하도록 안내하세요.",
        user_id=user.id,
        username=user.username,
        temp_password=temp,
    )


# ── 레거시 알파 회원 일괄 이관(import) ─────────────────────────────────────────
# winnerstock 구 알파에서 파악한 기존 유료 고객을 핀큐AI 로 옮기기 위한 관리자 전용
# 멱등 등록 경로. register/trial-signup 을 재사용하지 않는다(그쪽은 텔레그램 알림·
# 무료체험 라이센스 로직이 붙어 이관 목적에 부적절). 아래 원칙을 지킨다:
#   • username 중복이면 절대 덮어쓰지 않고 skip(status="exists") — 재실행해도 동일 결과.
#   • 신규 회원은 임시난수 비번으로 생성하고, 평문 임시비번은 '응답에만' 반환(로그·DB평문 금지).
#   • 이메일은 없으므로 {username}@migrated.finq.local 플레이스홀더(unique 보장).
#   • 전화번호는 코드베이스의 정본 저장소인 TrialRegistration 에 저장(User 에 phone 컬럼
#     없음 — alert_fanout/crm_automation/password_reset 이 모두 여기서 조회).
#     단 이관 회원은 trial 만료 알림 대상이 아니므로 알림 플래그를 전부 발송완료로 선점한다.
#   • source/note/검증플래그 등 이관 메타는 UserSettings JSON 블롭에 둔다(스키마 변경 불요).
#   • 라이센스는 기존 create_license 로직을 재사용해 활성 부여(무기한=장기 3650일).

MIGRATED_LICENSE_TYPE = "paid"          # 이관(유료) 회원 — 어드민 결제 등록과 동일 등급 표기
MIGRATED_LICENSE_DAYS = 3650            # license_until 미지정 시 장기(≈10년, 사실상 무기한)
MIGRATED_EMAIL_DOMAIN = "migrated.finq.local"


def _digits_only(s: Optional[str]) -> str:
    return re.sub(r"\D", "", s or "")


def _is_masked_phone(phone: Optional[str]) -> bool:
    """마스킹/불완전 번호 판별.

    완전한 국내 휴대폰(숫자 10~11자리)이 아니면 True. 마스킹 문자(*·x·?)가 있으면
    무조건 True. 예) '566-5-' → 숫자 4자리 → 마스킹, '010-1234-5678' → 11자리 → 정상.
    """
    if not phone:
        return False
    if any(ch in phone for ch in "*xX?"):
        return True
    return len(_digits_only(phone)) not in (10, 11)


def _unique_migrated_email(db: Session, username: str) -> str:
    """{username}@migrated.finq.local 플레이스홀더. 충돌 시 random suffix 로 유니크 보장."""
    base = f"{username}@{MIGRATED_EMAIL_DOMAIN}"
    if not db.query(User).filter(User.email == base).first():
        return base
    for _ in range(5):
        cand = f"{username}.{secrets.token_hex(3)}@{MIGRATED_EMAIL_DOMAIN}"
        if not db.query(User).filter(User.email == cand).first():
            return cand
    return f"{username}.{secrets.token_hex(6)}@{MIGRATED_EMAIL_DOMAIN}"


def _parse_license_until(raw: str) -> Optional[datetime]:
    """ISO 문자열(날짜 또는 일시)을 tz-aware datetime 으로 파싱. 실패 시 None."""
    try:
        dt = datetime.fromisoformat((raw or "").strip().replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


class MemberImportItem(BaseModel):
    username: str
    full_name: str
    phone: Optional[str] = None
    source: str = "알파이관"
    note: Optional[str] = None
    broker: Optional[str] = None
    license_until: Optional[str] = None  # ISO. 없으면 장기(무기한) 활성 라이센스


class MemberImportRequest(BaseModel):
    members: List[MemberImportItem]
    dry_run: bool = False


class ImportCreated(BaseModel):
    username: str
    user_id: Optional[int] = None       # dry_run 이면 None(예상만)
    temp_password: Optional[str] = None  # dry_run 이면 None. 평문은 이 응답에서만 노출


class ImportSkipped(BaseModel):
    username: str
    reason: str                          # exists / empty_username / duplicate_in_batch / invalid_license_until


class ImportSummary(BaseModel):
    created: int
    skipped: int


class MemberImportResponse(BaseModel):
    created: List[ImportCreated]
    skipped: List[ImportSkipped]
    summary: ImportSummary
    dry_run: bool = False


@router.post(
    "/import",
    response_model=MemberImportResponse,
    summary="레거시 알파 회원 일괄 이관(관리자) — 멱등 생성",
)
def import_members(
    body: MemberImportRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """기존 알파 고객을 핀큐AI 로 일괄 이관한다(멱등).

    dry_run=true 면 DB 를 전혀 변경하지 않고 각 회원의 예상 처리결과(create/exists)만 반환한다.
    """
    created: List[ImportCreated] = []
    skipped: List[ImportSkipped] = []
    seen: set[str] = set()  # 같은 요청 배치 내 username 중복 방지(멱등 일관성)

    for m in body.members:
        username = (m.username or "").strip()
        if not username:
            skipped.append(ImportSkipped(username=m.username or "", reason="empty_username"))
            continue

        if username in seen:
            skipped.append(ImportSkipped(username=username, reason="duplicate_in_batch"))
            continue
        seen.add(username)

        # license_until 선검증(잘못된 값이면 이 회원만 skip — 부분쓰기 방지)
        until_dt: Optional[datetime] = None
        if m.license_until:
            until_dt = _parse_license_until(m.license_until)
            if until_dt is None:
                skipped.append(ImportSkipped(username=username, reason="invalid_license_until"))
                continue

        # ── 멱등: 이미 있으면 절대 건드리지 않고 skip ──────────────────────────
        if db.query(User).filter(User.username == username).first():
            skipped.append(ImportSkipped(username=username, reason="exists"))
            continue

        # ── dry_run: 생성 예정만 보고, DB 변경 없음 ───────────────────────────
        if body.dry_run:
            created.append(ImportCreated(username=username, user_id=None, temp_password=None))
            continue

        # ── 신규 생성 (회원별 예외는 격리 — 한 명 실패가 배치 전체를 500 시키지 않음) ─────
        try:
            temp = _gen_temp_password()
            email = _unique_migrated_email(db, username)
            user = User(
                username=username,
                email=email,
                hashed_password=get_password_hash(temp),
                full_name=m.full_name,
                is_active=True,
                is_admin=False,
            )
            db.add(user)
            db.flush()  # user.id 확보

            # 전화번호 → TrialRegistration(정본 연락처 저장소). 이관 회원은 trial 알림
            # 대상이 아니므로 발송 플래그를 전부 선점(스케줄러가 fake 이메일로 알림 시도하지 않게).
            phone_raw = (m.phone or "").strip()
            masked = _is_masked_phone(phone_raw) if phone_raw else False
            if phone_raw:
                db.add(TrialRegistration(
                    user_id=user.id,
                    full_name=m.full_name,
                    email=email,
                    phone=phone_raw[:20],
                    broker=(m.broker or "")[:50],
                    welcome_sent=True,
                    d3_notified=True,
                    d1_notified=True,
                    expired_notified=True,
                ))

            # 이관 메타 → UserSettings JSON(스키마 변경 불요). 민감정보 최소화(번호 원문은
            # TrialRegistration 에만 두고 여기엔 검증 플래그만).
            note = (m.note or "").strip()
            if masked and "번호확인필요" not in note:
                note = (note + " 번호확인필요").strip()
            migration_meta = {
                "source": (m.source or "").strip(),
                "note": note,
                "broker": (m.broker or "").strip(),
                "phone_present": bool(phone_raw),
                "phone_verified": (False if phone_raw else None),  # 이관 회원은 신규 시스템 SMS 미검증
                "phone_masked": (masked if phone_raw else None),
                "license_until": until_dt.isoformat() if until_dt else None,
                "imported_by": getattr(admin, "username", None),
                "imported_at": datetime.now(timezone.utc).isoformat(),
            }
            db.add(UserSettings(
                user_id=user.id,
                data=json.dumps({"migration": migration_meta}, ensure_ascii=False),
            ))

            # 라이센스 — 기존 create_license 로직 재사용(내부 commit). 이후 정확한 만료일/증권사 보정.
            lic = create_license(db, user.id, license_type=MIGRATED_LICENSE_TYPE, days=MIGRATED_LICENSE_DAYS)
            if until_dt is not None:
                lic.end_date = until_dt
            if m.broker:
                lic.broker_name = m.broker[:50]
            db.commit()

            created.append(ImportCreated(username=username, user_id=user.id, temp_password=temp))
        except Exception as _e:  # noqa: BLE001 — 회원별 실패 격리(부분쓰기 롤백 + 사유 노출)
            db.rollback()
            skipped.append(ImportSkipped(username=username, reason=f"error: {type(_e).__name__}: {str(_e)[:180]}"))
            logger.warning("[member-import] %s 생성 실패: %s", username, _e)
            continue

    # 로그에는 집계·username 만(임시비번·전화번호 등 민감정보 금지).
    logger.info(
        "[member-import] admin=%s dry_run=%s created=%d skipped=%d",
        getattr(admin, "username", "?"), body.dry_run, len(created), len(skipped),
    )

    return MemberImportResponse(
        created=created,
        skipped=skipped,
        summary=ImportSummary(created=len(created), skipped=len(skipped)),
        dry_run=body.dry_run,
    )
