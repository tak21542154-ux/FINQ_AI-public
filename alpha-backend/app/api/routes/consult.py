"""상담 신청 API 라우터"""
import logging

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.database import get_db
from app.models.models import ConsultLead, User  # ★ Base.metadata 등록 체인(create_all 전 import 보장)
from app.services.telegram_alert import send_consult_alert
from app.services import lead_spam_guard

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/consult", tags=["Consult"])


class ConsultRequest(BaseModel):
    name: str
    phone: str
    message: str
    category: str = "other"
    # 유입귀속(first-touch) — 홈페이지 consult.php 가 finqFirstTouch() 로 실어 보낸다.
    # (기존엔 모델에 없어 조용히 버려졌음 → 2026-07 수용)
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_term: Optional[str] = None
    utm_content: Optional[str] = None
    referrer: Optional[str] = None
    session_id: Optional[str] = None
    # 허니팟(선택) — 사람은 볼 수 없는 칸(`consult.php:206`). 안 보내면 통과다.
    website_url: Optional[str] = None
    # 제출 시각(선택) — 폼을 연 시각(유닉스 타임스탬프, `consult.php:220` 의
    # `_form_loaded` 히든 칸). 안 보내면 통과다(`lead_spam_guard.enforce_submit_timing`).
    form_loaded: Optional[int] = None


class ConsultResponse(BaseModel):
    ok: bool
    message: str
    # ★접수가 실제로 어디에 남았는지를 숨기지 않는다(§178)★
    # `saved` 는 신청서가 서버에 저장돼 나중에 다시 찾을 수 있다는 뜻이고,
    # `notified` 는 담당자 알림이 실제로 나갔다는 뜻이다. 둘은 다른 사실이다.
    saved: bool = False
    notified: bool = False


class ConsultLeadItem(BaseModel):
    id: int
    name: str
    phone: str
    category: str
    message: str
    telegram_sent: bool
    matched_user_id: Optional[int] = None
    utm_source: str = ""
    created_at: Optional[str] = None


class ConsultLeadListResponse(BaseModel):
    total: int
    items: list[ConsultLeadItem]


def _digits(s: str) -> str:
    return "".join(ch for ch in (s or "") if ch.isdigit())


def _mask_phone(phone: str) -> str:
    """전화번호 마스킹(로그용 PII 보호): 010-1234-5678 → 010-****-5678."""
    d = _digits(phone)
    if len(d) >= 7:
        return d[:3] + "-****-" + d[-4:]
    return "***"


@router.post("/submit", response_model=ConsultResponse, summary="1:1 상담 신청")
def submit_consult(
    req: ConsultRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    1:1 상담 신청:
    - 이름 / 전화번호 / 문의 내용 수신
    - 관리자 텔레그램 즉시 알림
    - 전화번호가 기존 회원(무료체험 신청자)과 일치하면 CRM 터치포인트 기록
      (단계는 후퇴시키지 않음 — 상담 이력만 남김)
    """
    # ★허니팟 — `consult.php:42` 의 같은 검사. 무료체험과 한 벌의 판정을 쓴다★
    #  요청 제한보다 먼저 본다(PHP 원본과 같은 순서) — 잘못 걸린 사람이 한도까지 잃지 않게.
    lead_spam_guard.enforce_honeypot(req.website_url, lead_spam_guard.BUCKET_CONSULT)
    # ★제출 시각 — `consult.php:49` 의 "폼을 연 지 3초 안 제출은 막는다" 를 실제
    #  경로에서 한다★ 그 PHP 도 이 신청이 도달하지 않아 한 번도 돌지 않았다
    #  (BACKLOG P00 조각 ④). `form_loaded` 를 안 보내면 걸리지 않는다.
    #  ★허니팟 «뒤», 요청 제한 «앞»(PHP 원본과 같은 순서)★
    lead_spam_guard.enforce_submit_timing(req.form_loaded, lead_spam_guard.BUCKET_CONSULT)
    # ★IP 당 요청 제한 — `consult.php:12` 의 `alpha_consult_check_ip` 와 같은 규칙★
    #  그 PHP 는 실제 신청 경로가 아니라 한 번도 돌지 않았다(BACKLOG P00).
    #  칸은 무료체험과 따로다 — 상담을 냈다는 이유로 체험 신청이 막히면 안 된다.
    lead_spam_guard.enforce(lead_spam_guard.BUCKET_CONSULT, request)
    # ★전화번호 형식 — `consult.php:54` 의 `preg_match('/^010-\d{4}-\d{4}$/')` 를 실제
    #  경로에서 한다★ 그 PHP 도 이 신청이 도달하지 않아 한 번도 돌지 않았다
    #  (BACKLOG P00 조각 ③). 무료체험과 **같은 한 벌**을 쓴다 — 두 신청서가 서로 다른
    #  답을 내면 어느 쪽이 진짜 규칙인지 아무도 모르게 된다.
    #  ★요청 제한 «뒤» 에 본다(PHP 원본과 같은 순서)★
    #  ★아래부터는 이 `phone` 한 벌만 쓴다★ 저장·회원매칭·알림이 같은 문자열을 본다.
    phone = lead_spam_guard.enforce_phone(req.phone, lead_spam_guard.BUCKET_CONSULT)

    if len(req.name.strip()) < 2:
        raise HTTPException(status_code=422, detail="이름을 2자 이상 입력해주세요.")
    if len(req.message.strip()) < 10:
        raise HTTPException(status_code=422, detail="문의 내용을 10자 이상 입력해주세요.")

    # ── ① 먼저 저장한다 — 신청서가 사라질 수 있는 구간을 없앤다 ─────────────
    # ★왜 텔레그램보다 먼저인가★ 여기까지 오면 고객은 이미 「보내기」를 눌렀다.
    # 알림은 놓칠 수 있지만(네트워크·봇 토큰·채팅방 이동) 신청 자체를 잃어서는
    # 안 된다. 저장이 먼저 끝나야 그 뒤에 무엇이 실패해도 되찾을 수 있다.
    lead = None
    try:
        lead = ConsultLead(
            name=req.name.strip()[:80],
            phone=phone[:40],
            phone_digits=_digits(phone)[:20],
            category=(req.category or "other")[:40],
            message=req.message.strip(),
            telegram_sent=False,          # 아직 안 보냈다 — 사실대로 둔다
            utm_source=(req.utm_source or "")[:100],
            referrer=(req.referrer or "")[:300],
        )
        db.add(lead)
        db.commit()
        db.refresh(lead)
    except Exception:
        db.rollback()
        lead = None
        logger.exception("CONSULT_LEAD_SAVE_FAILED")

    tg_ok = False
    try:
        tg_ok = bool(send_consult_alert(
            name=req.name.strip(),
            phone=phone,
            message=req.message.strip(),
        ))
    except Exception:
        tg_ok = False  # 알림 실패해도 저장돼 있으면 접수는 성공

    # 알림이 실제로 나갔는지를 접수 원본에 사실대로 적는다(추정하지 않는다).
    # ★못 적어도 접수는 접수다★ 이 기록이 실패해도 위에서 저장한 신청서는 남는다.
    if lead is not None and tg_ok:
        try:
            lead.telegram_sent = True
            db.commit()
        except Exception:
            db.rollback()

    # ★둘 다 실패했으면 접수됐다고 말하지 않는다(§178)★ 저장도 안 됐고 알림도
    # 안 나갔다면 이 신청서는 세상 어디에도 없다. 그런데도 「곧 연락드리겠습니다」
    # 라고 답하면 고객은 기다리기만 하다 끝난다 — 그 자리에서 실패를 알려
    # 다시 시도하거나 전화로 연락할 수 있게 한다.
    if lead is None and not tg_ok:
        raise HTTPException(
            status_code=503,
            detail="지금 상담 신청을 접수하지 못했습니다. 잠시 후 다시 시도해 주시거나 전화로 연락해 주세요.",
        )

    # CRM 연동 — 전화번호로 기존 회원 매칭 → 상담 터치포인트 기록(best-effort)
    matched_uid = None
    try:
        from app.models.models import TrialRegistration
        from app.models.crm import CustomerLifecycle, LifecycleStage, TouchpointChannel, TouchpointDirection
        from app.services.lifecycle_engine import LifecycleEngine

        norm = _digits(phone)
        if norm and len(norm) >= 4:
            # 전체 로드 대신 마지막 4자리로 후보만 SQL 조회 후 파이썬에서 정규화 완전일치 검증.
            # (전화번호가 다양한 포맷으로 저장될 수 있어 SQL 완전일치는 불가 → 후보 축소 + 검증)
            last4 = norm[-4:]
            candidates = db.query(TrialRegistration).filter(
                TrialRegistration.phone.like(f"%{last4}%")
            ).all()
            for tr in candidates:
                if _digits(tr.phone) == norm and tr.user_id:
                    matched_uid = tr.user_id
                    break
        if matched_uid:
            eng = LifecycleEngine(db)
            eng.log_touchpoint(
                user_id=matched_uid,
                channel=TouchpointChannel.CALL,
                direction=TouchpointDirection.IN,
                content=f"상담 신청 [{req.category}]: {req.message.strip()[:120]}",
                created_by="consult",
            )
            # 아직 리드/방문 단계면 CONSULT 로 전진(이미 trial/paid 등이면 후퇴 금지)
            lc = db.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == matched_uid).first()
            if lc and lc.current_stage in (LifecycleStage.VISITOR.value, LifecycleStage.LEAD.value):
                lc.current_stage = LifecycleStage.CONSULT.value
                db.commit()
    except Exception:
        db.rollback()

    # 접수 원본에도 매칭 결과를 남긴다 — 운영자가 목록에서 「기존 회원인가」를 알 수 있게.
    if lead is not None and matched_uid:
        try:
            lead.matched_user_id = matched_uid
            db.commit()
        except Exception:
            db.rollback()

    # 유입귀속 — 상담 리드도 어느 경로에서 왔는지 남긴다(best-effort, 매칭 안 돼도 기록).
    try:
        from app.api.routes.analytics import record_lead_attribution
        record_lead_attribution(
            db, event="consult_lead", user_id=matched_uid,
            utm_source=req.utm_source, utm_medium=req.utm_medium,
            utm_campaign=req.utm_campaign, utm_term=req.utm_term,
            utm_content=req.utm_content, referrer=req.referrer,
            session_id=req.session_id, path="/consult/submit",
        )
    except Exception:
        pass

    # durable 리드 기록 — 알림 실패·미매칭이어도 상담 접수가 유실되지 않도록 구조화 로그(PII 마스킹).
    logger.info(
        "CONSULT_LEAD id=%s name=%s phone=%s category=%s telegram=%s matched_user=%s "
        "source=%s msg_len=%d",
        lead.id if lead is not None else "unsaved",
        req.name.strip()[:20], _mask_phone(phone), req.category,
        "sent" if tg_ok else "failed", matched_uid or "none",
        (req.utm_source or "direct")[:50], len(req.message.strip()),
    )

    # 저장에 실패했지만 알림은 나간 경우 — 「완료」라고 뭉뚱그리지 않는다.
    # 담당자에게 전달은 됐으므로 접수는 접수지만, 서버에 남지 않았다는 사실이
    # 응답에 그대로 실린다(saved=False).
    return ConsultResponse(
        ok=True,
        message="상담 신청이 완료되었습니다. 담당자가 곧 연락드리겠습니다.",
        saved=lead is not None,
        notified=tg_ok,
    )


@router.get(
    "/leads",
    response_model=ConsultLeadListResponse,
    summary="상담 신청 목록(운영자)",
)
def list_consult_leads(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """접수된 상담 신청을 최신순으로 돌려준다(운영자 전용).

    ★왜 필요한가★ 지금까지 상담 신청을 볼 수 있는 곳은 텔레그램 한 곳뿐이었다.
    알림을 놓치면 그 신청은 되찾을 방법이 없었다. 이 목록은 접수 원본을 그대로
    읽는다 — `telegram_sent=False` 인 줄이 「알림을 놓친 신청」이다.

    ★개인정보★ 운영자 인증(`get_current_admin`)이 있어야만 열린다. 상담에 필요한
    이름·전화·문의 내용만 돌려주고, 그 밖의 회원 정보는 담지 않는다.
    """
    q = db.query(ConsultLead).order_by(ConsultLead.id.desc())
    total = q.count()
    rows = q.offset(offset).limit(limit).all()
    return ConsultLeadListResponse(
        total=total,
        items=[
            ConsultLeadItem(
                id=r.id,
                name=r.name or "",
                phone=r.phone or "",
                category=r.category or "other",
                message=r.message or "",
                telegram_sent=bool(r.telegram_sent),
                matched_user_id=r.matched_user_id,
                utm_source=r.utm_source or "",
                created_at=r.created_at.isoformat() if r.created_at else None,
            )
            for r in rows
        ],
    )
