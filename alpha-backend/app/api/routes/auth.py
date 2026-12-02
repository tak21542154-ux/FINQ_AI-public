import logging
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session
from datetime import datetime, timedelta, timezone
from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User, SocialAccount, PhoneVerification
from app.core.security import get_password_hash, verify_password
from app.schemas.schemas import UserRegister, UserLogin, TokenResponse, RefreshRequest
from app.services.auth_service import register_user, login_user, refresh_access_token
from app.services import signup_idempotency
from app.services import lead_spam_guard
# ★코드 꼴 판정은 ⟪한 벌⟫ 이다 — 베끼지 않고 그 자리에서 가져온다★
#   `password_reset.py` 가 2026-10-16 에 세운 그 잣대(`^[0-9]{6}$`)와 그 문장을
#   이 라우트도 쓴다. 자릿수가 갈라질 자리를 ★0곳★ 으로 둔다(시험이 못박는다).
from app.api.routes.password_reset import (
    RESET_CODE_LEN as PHONE_VERIFY_CODE_LEN,
    _code_looks_issued as _phone_code_looks_issued,
    _PHONE_CODE_SHAPE_FAULT as _PHONE_VERIFY_CODE_SHAPE_FAULT,
)

router = APIRouter(prefix="/api/auth", tags=["인증"])
logger = logging.getLogger(__name__)

# ★휴대폰 자릿수 잣대 — 가입과 인증번호 발송이 ⟪같은 한 벌⟫ 을 쓴다★
#   `POST /api/auth/phone-verify/request` 는 2026-07 부터 10자리 미만을 400 으로
#   거절해 왔는데, 정작 가입(`trial-signup`)은 ⟪숫자 한 글자⟫ 면 받아 그 번호를
#   계정의 연락처로 박았다. 두 자리에 같은 값·같은 문장을 쓴다.
_PHONE_MIN_DIGITS = 10
_PHONE_INVALID_DETAIL = "올바른 휴대폰 번호를 입력하세요."


def _log_access(request: Request, event: str, *, user_id=None, username_tried=None) -> None:
    """접속 로그 기록 — best-effort. ★기록 실패가 로그인/가입 흐름을 절대 막지 않는다★.

    IP/UA 는 record_access_from_request 내부에서 추출되며, 원문 IP 는 저장되지 않고
    해시(ip_hash)+앞2옥텟(ip_prefix)으로만 남는다(개인정보 최소화).
    """
    try:
        from app.api.routes.access_logs import record_access_from_request
        record_access_from_request(
            request, event=event, user_id=user_id, username_tried=username_tried,
        )
    except Exception:  # noqa: BLE001 — 접속 로그 기록이 인증 흐름을 깨선 안 된다
        pass


class RegisterRequest(UserRegister):
    """회원가입 + 유입 출처 귀속(선택). UserRegister 를 확장해 하위호환 유지
    (기존 username/email/password/full_name 만 보내도 그대로 동작).
    """
    utm_source: str | None = None
    utm_medium: str | None = None
    utm_campaign: str | None = None
    utm_term: str | None = None
    utm_content: str | None = None
    referrer: str | None = None
    session_id: str | None = None


@router.post("/register", response_model=TokenResponse, summary="회원가입")
def register(data: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    token = register_user(db, UserRegister(
        username=data.username, email=data.email,
        password=data.password, full_name=data.full_name,
    ))
    # 가입 직후 로그인 토큰 발급 → 접속 로그 기록(best-effort).
    _log_access(request, "login", user_id=token.user_id)
    # 가입 출처 귀속(선택) — signup_start 이벤트로 first-touch 기록(best-effort).
    try:
        from app.api.routes.analytics import record_signup_attribution
        record_signup_attribution(
            db, user_id=token.user_id,
            utm_source=data.utm_source, utm_medium=data.utm_medium,
            utm_campaign=data.utm_campaign, utm_term=data.utm_term,
            utm_content=data.utm_content, referrer=data.referrer,
            session_id=data.session_id, path="/auth/register",
        )
    except Exception:
        pass
    return token


# ── 7일 무료체험 원클릭 가입 (2026-07) ────────────────────────────────────────
class TrialSignup(BaseModel):
    """프로그램 첫 화면 '7일 무료체험' 팝업 입력."""
    full_name: str            # 이름 (필수)
    phone: str                # 연락처 (필수 — 어드민 상담용)
    username: str             # 로그인 아이디 (필수)
    password: str             # 비밀번호 (필수)
    email: str | None = None  # 선택 — 미입력 시 자동 생성
    consent: bool = False     # 약관/개인정보 동의 (필수 True)
    # ── 유입 출처 귀속(선택) — 방문 비콘/랜딩페이지가 전달 (2026-07) ─────────────
    utm_source: str | None = None
    utm_medium: str | None = None
    utm_campaign: str | None = None
    utm_term: str | None = None
    utm_content: str | None = None
    referrer: str | None = None
    session_id: str | None = None
    # ── 재전송 멱등 키(선택) — 클라이언트가 «한 번의 가입 시도»마다 하나 만든다 ──
    #   폰은 답이 늦으면 같은 요청을 한 번 더 보낸다(`RESEND_SAFE_PATHS`). 그때
    #   같은 키가 오면 1차의 결과(토큰)를 그대로 돌려줘 고객이 「이미 사용 중인
    #   아이디」를 읽지 않게 한다. 안 보내면 종전 동작 그대로다(하위호환).
    idempotency_key: str | None = None


@router.post("/trial-signup", response_model=TokenResponse, summary="7일 무료체험 가입")
def trial_signup(data: TrialSignup, request: Request, db: Session = Depends(get_db)):
    """무료체험 가입 = 회원가입 + 7일 trial 라이센스 + CRM 유입. 재전송에 멱등.

    ★같은 `idempotency_key` 로 두 번 들어오면 두 번 처리하지 않는다★
    폰의 콜드스타트 재전송(20초 무응답 → 같은 요청 1회 더)이 계정을 만든 뒤
    「이미 사용 중인 아이디입니다」로 거절되던 자리다. 키가 있으면 1차가 끝나기를
    기다렸다가 **1차와 같은 토큰**을 돌려준다 — 고객은 아무것도 하지 않고 들어간다.

    ★키가 없거나 못 쓸 꼴이면 종전 경로 그대로다★ 구버전 클라이언트·데스크톱은
    이 칸을 안 보내므로 동작이 한 줄도 달라지지 않는다.
    ★1차가 실패로 끝났으면 아무것도 붙잡지 않는다★ 실패를 재생하지 않는다(§178).
    """
    key = signup_idempotency.normalize_key(data.idempotency_key)
    if key is None:
        return _trial_signup_core(data, request, db)

    username = (data.username or "").strip()
    with signup_idempotency.slot(key) as s:
        cached = s.cached_for(username)
        if cached is not None:
            logger.info(f"[trial-signup] 재전송 감지 — 1차 결과를 그대로 반환: {username}")
            return cached
        token = _trial_signup_core(data, request, db)
        s.store(username, token)
        return token


def _trial_signup_core(data: TrialSignup, request: Request, db: Session) -> TokenResponse:
    """무료체험 가입 = 회원가입 + 7일 trial 라이센스 + CRM(어드민) 유입 을 한 번에.

    성공 시 즉시 로그인 토큰을 반환(팝업에서 바로 입장). 가입 정보(이름/연락처)는
    CRM 라이프사이클/터치포인트로 기록되어 어드민 회원/체험 화면에 즉시 표시된다.
    """
    if not data.consent:
        raise HTTPException(400, "개인정보 수집·이용 및 이용약관 동의가 필요합니다.")
    if not (data.full_name or "").strip():
        raise HTTPException(400, "이름을 입력해주세요.")
    _phone_digits = _norm_phone(data.phone)
    if not _phone_digits:
        raise HTTPException(400, "연락처를 입력해주세요.")
    # ★토막 번호로 계정이 만들어지던 자리(조각 ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ ⑵)★
    #   종전엔 「숫자 한 글자」 면 지나갔다 — 「010」 으로 만든 계정은 그 세 글자가
    #   `TrialRegistration.phone`(= SMS 비밀번호 재설정의 ★대조원★)에 박히고,
    #   같은 서버의 `phone-verify/request` 는 그 번호를 400 으로 거절하므로
    #   ★비밀번호를 잊으면 돌아올 문이 0개★ 였다(이메일은 이 경로에서 선택이라
    #   자리채움 주소가 박히는 고객도 있다). 폰·PC 가입 창은 이미 이 자릿수를
    #   요구한다 — ★서버만 0회 세고 있었다★.
    #   ★자릿수만 본다★ 형식 판정(011·016·02 를 가리는 것)은 사람이 정할 몫이라
    #   한 줄도 넣지 않는다 — 10자리 이상은 종전과 똑같이 지나간다.
    if len(_phone_digits) < _PHONE_MIN_DIGITS:
        raise HTTPException(400, _PHONE_INVALID_DETAIL)
    if len((data.username or "").strip()) < 4:
        raise HTTPException(400, "아이디는 4자 이상 입력해주세요.")
    if len(data.password or "") < 4:
        raise HTTPException(400, "비밀번호는 4자 이상 입력해주세요.")

    phone_norm = _phone_digits
    # #3 휴대폰 본인인증 게이트 — 실 SMS provider 가 설정된 경우에만 강제(운영).
    #   mock 모드(키 미설정)에서는 실발송이 없어 인증이 불가하므로 게이트를 적용하지 않는다.
    #   → 회장님이 SMS 키를 .env 에 넣으면 자동으로 가입 시 휴대폰 인증이 필수가 된다.
    try:
        from app.services import sms_service
        if sms_service.is_configured() and not _is_phone_verified(db, phone_norm):
            raise HTTPException(403, "휴대폰 본인인증을 먼저 완료해주세요.")
    except HTTPException:
        raise
    except Exception:  # noqa: BLE001 — 판별 실패가 가입을 막지 않도록(안전)
        pass
    # 이메일 미입력 시 자동 생성(로그인엔 아이디 사용 — 이메일은 유니크 충족용)
    # ★서버가 지은 주소가 새로 막히지 않게 한다(2026-10-01 · 조각 ᵈʳᵛ-ʳᵉᵍᵉᵐᵃˡᶠ)★
    #   `register_user()` 가 이제 이메일 형식을 본다. 아이디에 공백이나 `@` 가 들어
    #   있으면(길이 4자 말고는 아이디 글자 제약이 0줄이다) 여기서 지은 더미가 그 검사에
    #   걸려 **종전에는 되던 가입이 422** 가 된다. 그 회에는 휴대폰 숫자로 짓는다 —
    #   홈페이지 무료체험(`trial.py:440`)이 이미 쓰는 방식과 같다.
    _local = re.sub(r"[\s@]+", "", data.username.strip())
    if _local != data.username.strip() or not _local:
        _local = phone_norm or "trial"
    email = (data.email or "").strip() or f"{_local}@trial.alpha-system.local"

    # 1) 회원가입 (User + Account + 온보딩 signup 기록)
    token = register_user(db, UserRegister(
        username=data.username.strip(),
        email=email,
        password=data.password,
        full_name=data.full_name.strip(),
    ))
    uid = token.user_id

    # 2) 7일 trial 라이센스 발급 (만료 게이팅 활성)
    try:
        from app.services.license_service import create_license
        create_license(db, uid, license_type="trial", days=7)
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[trial-signup] 라이센스 발급 실패(uid={uid}): {e}")

    # 2.5) 가입기록(TrialRegistration) — 휴대폰 본인확인 비밀번호 재설정의 대조원.
    #   과거엔 CRM notes 텍스트에만 연락처를 남겨 구조화 조회가 불가했다(2026-07-11 수정).
    try:
        from app.models.models import TrialRegistration
        if not db.query(TrialRegistration).filter(TrialRegistration.user_id == uid).first():
            db.add(TrialRegistration(
                user_id=uid,
                full_name=data.full_name.strip(),
                email=email,
                phone=phone_norm,
                broker="미선택",  # 데스크톱 가입은 증권사를 나중에 연동
            ))
            db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        logger.warning(f"[trial-signup] TrialRegistration 기록 실패(uid={uid}): {e}")

    # 3) CRM 유입 — 어드민 회원/체험 화면에 이름·연락처와 함께 즉시 표시
    try:
        from app.models.crm import CustomerLifecycle, CustomerTouchpoint
        lc = db.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == uid).first()
        if lc is None:
            lc = CustomerLifecycle(user_id=uid, current_stage="trial")
            db.add(lc)
        else:
            lc.current_stage = "trial"
        lc.notes = f"이름:{data.full_name.strip()} / 연락처:{phone_norm} / 무료체험(데스크톱)"
        db.add(CustomerTouchpoint(
            user_id=uid, lifecycle_id=uid,
            channel="app", direction="inbound",
            content=f"7일 무료체험 가입 — {data.full_name.strip()}({phone_norm})",
            created_by="trial_signup",
        ))
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        logger.warning(f"[trial-signup] CRM 유입 기록 실패(uid={uid}): {e}")

    # 4) 가입 출처 귀속(선택) — signup_start 이벤트로 first-touch 기록(best-effort).
    try:
        from app.api.routes.analytics import record_signup_attribution
        record_signup_attribution(
            db, user_id=uid,
            utm_source=data.utm_source, utm_medium=data.utm_medium,
            utm_campaign=data.utm_campaign, utm_term=data.utm_term,
            utm_content=data.utm_content, referrer=data.referrer,
            session_id=data.session_id, path="/auth/trial-signup",
        )
    except Exception:
        pass

    # 가입 직후 로그인 토큰 발급 → 접속 로그 기록(best-effort).
    _log_access(request, "login", user_id=uid)

    logger.info(f"[trial-signup] 신규 무료체험: uid={uid} {data.username} {phone_norm}")
    return token


@router.post("/login", response_model=TokenResponse, summary="로그인")
def login(data: UserLogin, request: Request, db: Session = Depends(get_db)):
    """로그인 + 접속 로그 기록. 성공→'login', 실패→'login_fail'(시도 아이디 기록).

    ★기록은 best-effort — 로그인 성공/실패 판정 자체를 절대 바꾸지 않는다★.
    """
    try:
        token = login_user(db, data)
    except HTTPException:
        # 실패(비번오류/잠금/비활성) — 시도된 아이디로 조회되는 user 가 있으면 user_id 도 채운다.
        try:
            uid = None
            if data.username:
                # ★로그인과 같은 눈으로 찾는다(2026-10-01 · 조각 ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ)★
                # 이메일로 로그인하다 비밀번호를 틀린 회도 「내 기록 › 접속」의
                # 내 줄에 붙어야 한다 — 아이디로만 찾으면 user_id 가 비어
                # 고객이 제 실패를 못 본다(§178).
                from app.services.auth_service import resolve_login_user
                u = resolve_login_user(db, data.username)
                uid = u.id if u is not None else None
            _log_access(request, "login_fail", user_id=uid, username_tried=data.username)
        except Exception:  # noqa: BLE001
            pass
        raise
    _log_access(request, "login", user_id=token.user_id)
    return token


@router.post("/refresh", response_model=TokenResponse, summary="토큰 갱신")
def refresh(data: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    token = refresh_access_token(db, data.refresh_token)
    _log_access(request, "token_refresh", user_id=token.user_id)
    return token


@router.post("/logout", summary="로그아웃 — 접속 기록에 한 줄 남기기")
def logout(request: Request, current_user: User = Depends(get_current_user)):
    """로그아웃을 고객의 접속 기록(「내 기록 › 접속」)에 남긴다.

    ★이 라우트가 하는 일은 «기록» 하나뿐이다(§178)★ 액세스 토큰은 JWT 라 서버가
    들고 있는 자리가 0곳이어서 여기서 폐기할 수 있는 것이 없다 — 토큰·refresh 를
    버리는 일은 클라이언트가 한다. 그래서 이 줄의 뜻은 **「이 기기에서 로그아웃을
    눌렀다」**이지 「그 토큰이 더는 안 먹는다」가 아니다. 이름표도 그 뜻이다.

    ★왜 이 자리가 필요했나★ `access_logs.VALID_EVENTS` 에 `logout` 이 있고 두 기기가
    이미 「로그아웃」이라는 이름표까지 갖고 있는데(`accessLogView.accessEventLabel`),
    **적는 자리가 0건**이었다(`git grep -c record_access` — auth.py 의 다섯 자리는
    login·login_fail·token_refresh 뿐). 그래서 보안 화면에는 들어온 자리만 줄줄이
    서고 «내가 끝낸 자리»는 한 줄도 없어, 고객이 「이 기기 세션을 내가 닫았나」를
    가를 단서가 0곳이었다.

    ★기록이 터져도 200 이다★ `_log_access` 가 전부 삼킨다 — 로그아웃을 막을 이유가
    0건이다(로그인 쪽과 같은 규칙).
    """
    _log_access(request, "logout", user_id=current_user.id)
    return {"ok": True}


# ── 계정 삭제(탈퇴) — Apple 심사 가이드라인 5.1.1(v) (2026-07-12) ─────────────
class AccountDeleteRequest(BaseModel):
    """계정 삭제 본인 재확인.

    password: 일반(비번을 아는) 계정 — 비밀번호 재확인.
    confirm:  소셜 가입 계정 — 소셜 1초 가입은 무작위 비밀번호가 자동 부여되어
              사용자가 자기 비밀번호를 모른다. SocialAccount 연동이 있는 계정은
              password 대신 confirm="삭제" 로 대체 확인을 허용한다.
    """
    password: str | None = None
    confirm: str | None = None


def _scrub_user_pii(db: Session, user: User) -> dict:
    """soft delete 시 PII 최소화 + 자동매매 관련 리소스 정지.

    보존(법정 보존의무 — 전자상거래법 §6: 계약·대금결제·재화공급 5년, 분쟁처리 3년):
      orders / order_queue / order_logs / order_executions / licenses / payments
      및 CRM 상담·터치포인트 기록은 삭제·변경하지 않는다 (user_id FK 유지).
    커뮤니티 글/댓글: 익명 닉네임 표시 규칙 그대로 유지(변경 없음).

    Returns:
        {"runtimes_halted": int, "runtimes_failed": int,
         "snipers_halted": int, "snipers_failed": int}
        — DB 상태가 아니라 **실제로 돌던 매매 엔진·코인 봇을 끊었는가**. 못 끊은
          것은 성공으로 세지 않는다(§178). 호출자가 고객·어드민에게 사실대로 알린다.
    """
    uid = user.id

    # ① User PII 마스킹 (username/email 은 unique — id 기반 합성값으로 대체)
    user.full_name = ""
    masked_username = f"deleted_{uid}"
    if db.query(User).filter(User.username == masked_username, User.id != uid).first():
        masked_username = f"deleted_{uid}_{secrets.token_hex(3)}"  # 우연한 선점 충돌 회피
    user.username = masked_username
    user.email = f"deleted_{uid}@deleted.alpha-system.local"
    # 재로그인/재설정 경로 차단 — 비밀번호는 아무도 모르는 무작위 값으로 교체
    from app.core.security import get_password_hash
    user.hashed_password = get_password_hash(secrets.token_urlsafe(32))
    user.telegram_chat_id = None
    user.telegram_alerts_enabled = False
    user.discord_webhook_url = None
    user.discord_alerts_enabled = False
    user.slack_webhook_url = None
    user.slack_alerts_enabled = False
    user.totp_secret = None
    user.totp_enabled = False
    user.totp_verified_at = None
    user.email_verified_at = None
    user.reset_code_hash = None
    user.reset_code_expires = None
    user.reset_attempts = 0
    user.phone_reset_attempts = 0
    user.phone_reset_locked_until = None
    user.phone_verify_code_hash = None
    user.phone_verify_expires = None
    user.phone_verify_attempts = 0

    # ② 가입기록(TrialRegistration) 연락처 마스킹 — 휴대폰 재설정 대조원 차단
    try:
        from app.models.models import TrialRegistration
        reg = db.query(TrialRegistration).filter(TrialRegistration.user_id == uid).first()
        if reg is not None:
            reg.full_name = "탈퇴회원"
            reg.phone = ""
            reg.email = user.email
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[account-delete] TrialRegistration 마스킹 실패(uid={uid}): {e}")

    # ③ 자동매매 리소스 정지 — 탈퇴 계정이 매매를 계속하면 안 된다.
    #    (증권사/거래소 API 키는 암호문 행을 파기하지 않고 비활성만 — soft delete 원칙)
    #
    #    ★DB 상태만 바꾸는 것으로는 부족하다(2026-09-06 실측)★ 인스턴스 매매 엔진은
    #    `instance_manager._runtime[id]` 의 asyncio task 로 따로 돌며
    #    `TradingInstance.status` 를 한 번도 읽지 않는다. 그래서 예전에는 **탈퇴한
    #    계정의 엔진이 프로세스가 죽을 때까지 실계좌에서 주문을 계속 냈다**(§178 —
    #    화면은 탈퇴 완료인데 실제로는 주문이 나간다). 여기서 실제로 끊는다.
    #
    #    ★엔진을 끊어도 코인 봇은 따로 돈다(2026-09-06 조각 ⓞ-2ᵃ)★ 스나이퍼 봇은
    #    `sniper_registry`(메모리)의 별개 asyncio 루프이고 `TradingInstance.status`
    #    도 `User.is_active` 도 읽지 않는다. 만료·어드민 정지 갈래는 조각 ⓞ-2 에서
    #    `halt_sniper_sync` 로 닫았지만 **탈퇴만 그대로 열려 있었다** — 탈퇴한
    #    계정의 봇이 거래소에서 실자금 주문을 계속 냈다. 같은 손잡이로 함께 끊는다.
    halt_stats = {"runtimes_halted": 0, "runtimes_failed": 0,
                  "snipers_halted": 0, "snipers_failed": 0,
                  # 아직 «시작하는 중» 이라 정지를 걸어만 둔 봇 — 멈춘 것도,
                  # 못 멈춘 것도 아니다(데몬이 뜨기 전에 접힌다).
                  "snipers_halt_requested": 0}
    try:
        from app.models.broker_credential import BrokerCredential
        for cred in db.query(BrokerCredential).filter(BrokerCredential.user_id == uid).all():
            cred.is_active = False
            cred.auto_login = False
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[account-delete] BrokerCredential 비활성 실패(uid={uid}): {e}")
    try:
        from app.models.exchange_credential import ExchangeCredential
        for cred in db.query(ExchangeCredential).filter(ExchangeCredential.user_id == uid).all():
            cred.is_active = False
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[account-delete] ExchangeCredential 비활성 실패(uid={uid}): {e}")
    try:
        from app.models.models import TradingInstance, ScheduledStrategy
        for inst in db.query(TradingInstance).filter(TradingInstance.user_id == uid).all():
            inst.status = "stopped"
            if hasattr(inst, "auto_start"):
                inst.auto_start = False
            # 탈퇴한 회원의 잔고가 sync 캐시에 남지 않게 한다 (조각 ㋿¹⁸¹).
            from app.services.instance_sync_engine import forget_instance
            forget_instance(inst.id)
            # ★실행 중인 매매 엔진을 실제로 끊는다★ (2026-09-06 조각 ⓞ-1)
            #   이 엔드포인트는 동기 `def` 라 FastAPI 스레드풀에서 돈다 =
            #   이벤트 루프 밖이다. 그래서 async `stop_instance` 를 부를 수 없고,
            #   `halt_runtime_sync` 로 task 가 속한 루프에 넘겨서 끊는다.
            try:
                from app.services.instance_manager import instance_manager
                halt = instance_manager.halt_runtime_sync(inst.id)
            except Exception as exc:  # noqa: BLE001
                halt = {"halted": False, "reason": f"error: {exc}"}
            if halt.get("halted"):
                halt_stats["runtimes_halted"] += 1
            elif halt.get("reason") not in ("no_runtime", "not_alive"):
                # ★조용히 넘기면 탈퇴 계정이 계속 주문하는 것을 아무도 모른다★
                halt_stats["runtimes_failed"] += 1
                logger.error(
                    "[account-delete] 인스턴스 #%s 매매 엔진을 끊지 못했다 "
                    "★탈퇴 계정인데 주문이 계속 나갈 수 있다★ uid=%s 사유=%s",
                    inst.id, uid, halt.get("reason"),
                )

            # ★코인 스나이퍼 봇은 인스턴스 엔진과 별개로 돈다★ (조각 ⓞ-2ᵃ)
            #   ★청산은 하지 않는다★ 탈퇴는 "더 사고팔지 마라" 이지 "지금 시장가로
            #   팔아라" 가 아니다 — 되돌릴 수 없는 실자금 처분을 임의로 하지 않는다.
            try:
                from app.services.instance_manager import (
                    instance_manager as _mgr, SNIPER_HALT_ACCOUNT_DELETED,
                )
                sniper = _mgr.halt_sniper_sync(
                    db, inst.id, reason=SNIPER_HALT_ACCOUNT_DELETED,
                )
            except Exception as exc:  # noqa: BLE001
                sniper = {"was_running": False, "stopped": False,
                          "still_running": False, "outcome": f"error: {exc}"}
            if sniper.get("stopped"):
                halt_stats["snipers_halted"] += 1
            elif sniper.get("halt_requested"):
                # ★탈퇴 화면에 없는 경보를 띄우지 않는다★ 이 봇은 아직 뜨는
                #   중이라 멈추지는 못했지만 데몬이 생기기 전에 접힌다 — 거래소로
                #   주문이 나가지 않는다. 「못 끊었다」로 세면 고객에게 미체결
                #   주문을 확인하라고 잘못 말하게 된다.
                halt_stats["snipers_halt_requested"] += 1
                logger.warning(
                    "[account-delete] 인스턴스 #%s 코인 봇은 시작하는 중이라 정지를 "
                    "걸어 뒀다 — 데몬이 뜨기 전에 접힌다 uid=%s", inst.id, uid,
                )
            elif sniper.get("was_running"):
                # 돌던 봇을 못 멈춘 것만 실패다 — 한 번도 안 켠 계좌로
                # 없는 경보를 울리지 않는다.
                halt_stats["snipers_failed"] += 1
                logger.error(
                    "[account-delete] 인스턴스 #%s 코인 봇을 멈추지 못했다 "
                    "★탈퇴 계정인데 주문이 계속 나갈 수 있다★ uid=%s 사유=%s",
                    inst.id, uid, sniper.get("outcome"),
                )
        active = ("pending_entry", "entered")
        for st in (
            db.query(ScheduledStrategy)
            .filter(ScheduledStrategy.user_id == uid, ScheduledStrategy.status.in_(active))
            .all()
        ):
            st.status = "cancelled"
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[account-delete] 매매 리소스 정지 실패(uid={uid}): {e}")

    # ★일어난 일만 돌려준다(§178)★ 못 끊은 것이 있으면 호출자가 숨기지 않는다.
    return halt_stats


def _notify_admin_halt_failure(uid: int, failed: int, snipers_failed: int = 0) -> None:
    """탈퇴했는데 매매 엔진·코인 봇을 못 끊은 경우 어드민에게 즉시 알린다.

    ★이건 실계좌에서 주문이 계속 나갈 수 있는 상태다★ 로그에만 남기면 아무도
    안 본다. 만료 잠금 경로(`trial_expiry_scheduler`)와 같은 채널을 쓴다.
    발송 실패가 탈퇴 처리를 막아서는 안 된다(탈퇴는 이미 커밋됐다).
    """
    try:
        import os
        import httpx

        token = os.getenv("TELEGRAM_BOT_TOKEN", "")
        chat_id = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
        if not token or not chat_id:
            return
        now_kst = datetime.now(timezone.utc) + timedelta(hours=9)
        httpx.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={
                "chat_id": chat_id,
                "text": (
                    "🚨 *탈퇴 처리 — 매매를 끊지 못함* "
                    f"[{now_kst.strftime('%m/%d %H:%M')} KST]\n\n"
                    f"• 대상 uid: {uid}\n"
                    # ★센 것만 적는다(§178)★ 0건을 줄로 적으면 실제로 확인한 것과
                    #   아무 일도 없던 것이 같은 모양으로 보인다.
                    + (f"• 못 끊은 매매 엔진: {failed}건\n" if failed else "")
                    + (f"• 못 멈춘 코인 봇: {snipers_failed}건\n" if snipers_failed else "")
                    + "탈퇴한 계정인데 실계좌·거래소에서 주문이 계속 나갈 수 있습니다. "
                    "즉시 확인이 필요합니다."
                ),
                "parse_mode": "Markdown",
            },
            timeout=5,
        )
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[account-delete] 엔진 정지 실패 알림 전송 실패(uid={uid}): {e}")


@router.delete("/me", summary="계정 삭제(탈퇴) — soft delete")
def delete_my_account(
    data: AccountDeleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """본인 계정을 soft delete 한다 (Apple 5.1.1(v) 계정 삭제 요건).

    - is_active=False → 로그인/토큰/리프레시 전부 차단 (기존 비활성 체크 재사용)
    - token_version+1 → 전 기기 기존 JWT 즉시 무효화 (tv 클레임 대조)
    - PII 마스킹 — 단 법정 보존의무 거래기록(orders/체결/라이센스/결제)은 불변
    - 확인: 비밀번호 재확인. 소셜 연동 계정은 confirm="삭제" 로 대체 가능.
    """
    # deps 의 user 는 다른 세션일 수 있으므로 현재 세션에 다시 attach
    user = db.query(User).filter(User.id == current_user.id).first()
    if user is None:
        raise HTTPException(status_code=404, detail="사용자를 찾을 수 없습니다.")

    if user.is_admin:
        raise HTTPException(
            status_code=400,
            detail="관리자 계정은 앱에서 삭제할 수 없습니다. 다른 관리자에게 권한 해제를 요청하세요.",
        )

    from app.core.security import verify_password
    has_social = (
        db.query(SocialAccount).filter(SocialAccount.user_id == user.id).first() is not None
    )
    if data.password:
        # 비밀번호를 보낸 경우 — 소셜 여부와 무관하게 비밀번호로 재확인
        if not verify_password(data.password, user.hashed_password):
            raise HTTPException(status_code=403, detail="비밀번호가 일치하지 않습니다.")
    elif has_social:
        # 소셜 가입 계정 — 무작위 자동 비밀번호라 사용자가 알 수 없음 → 대체 확인
        if (data.confirm or "").strip() != "삭제":
            raise HTTPException(
                status_code=400,
                detail='소셜 로그인 계정입니다. 삭제를 진행하려면 confirm 필드에 "삭제" 를 입력해주세요.',
            )
    else:
        raise HTTPException(status_code=400, detail="비밀번호를 입력해주세요.")

    halt_stats = _scrub_user_pii(db, user)
    user.is_active = False
    user.login_fail_count = 0
    user.locked_until = None
    # 전 기기 세션 무효화 — deps/refresh 의 tv 대조로 기존 토큰 전부 폐기
    user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
    db.commit()

    logger.info(
        "[account-delete] 계정 삭제(soft) 완료 uid=%s 매매엔진 중단=%s건 실패=%s건 "
        "코인봇 중단=%s건 실패=%s건 시작중정지예약=%s건",
        user.id,
        (halt_stats or {}).get("runtimes_halted", 0),
        (halt_stats or {}).get("runtimes_failed", 0),
        (halt_stats or {}).get("snipers_halted", 0),
        (halt_stats or {}).get("snipers_failed", 0),
        (halt_stats or {}).get("snipers_halt_requested", 0),
    )

    # ★가짜 성공을 만들지 않는다(§178)★ 계정은 지웠는데 매매 엔진이나 코인 봇을
    #   못 끊었다면 그것은 "탈퇴 완료" 가 아니다 — 실계좌·거래소에서 주문이 계속
    #   나갈 수 있다. 고객에게도 사실대로 알리고, 어드민에게도 즉시 올린다.
    #   ★봇 실패도 같이 본다★ 엔진만 보고 「끊었다」고 하면 코인 봇이 살아 있는데
    #   멈췄다고 말하게 된다(조각 22 가 어드민 정지에서 고친 바로 그 버그다).
    failed = int((halt_stats or {}).get("runtimes_failed", 0) or 0)
    snipers_failed = int((halt_stats or {}).get("snipers_failed", 0) or 0)
    resp = {"deleted": True, "trading_halted": failed == 0 and snipers_failed == 0}
    if failed or snipers_failed:
        _notify_admin_halt_failure(user.id, failed, snipers_failed=snipers_failed)
        # 못 끊은 것만 적는다 — 안 돌던 것을 셈에 넣지 않는다.
        parts = []
        if failed:
            parts.append(f"매매 엔진 {failed}건")
        if snipers_failed:
            parts.append(f"코인 봇 {snipers_failed}건")
        resp["warning"] = (
            f"계정은 삭제됐지만 {' · '.join(parts)}을 끊지 못했습니다. "
            "증권사/거래소에서 주문이 계속 나갈 수 있으니 고객센터로 즉시 알려주시고, "
            "증권사·거래소 앱에서 미체결 주문과 남은 포지션을 확인해 주세요."
        )
    return resp


@router.get("/me", summary="내 정보 (마이페이지)")
def get_my_info(current_user: User = Depends(get_current_user)):
    """#27 마이페이지 — 아이디/이메일/이름 등 기본 정보(본인)."""
    return {
        "username": current_user.username,
        "email": current_user.email,
        "full_name": current_user.full_name or "",
        "is_admin": bool(getattr(current_user, "is_admin", False)),
        "email_verified": getattr(current_user, "email_verified_at", None) is not None,
    }


class ChangeEmailRequest(BaseModel):
    new_email: str


@router.patch("/me/email", summary="이메일 주소 변경 (마이페이지)")
def change_my_email(
    data: ChangeEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """#27 마이페이지 — 이메일 주소만 변경(아이디=username 은 변경 불가). 형식·중복 검증, 본인만.

    ★접속 기록을 남긴다(2026-09-30 · 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ)★ 여기까지 `_log_access` 호출이
    **0건**이었다 — 고친 것이 `logger.info` 한 줄뿐이라 그 기록은 **고객이 볼 수 없는
    서버 로그**다. 그런데 이 주소는 `password_reset.py` 가 **비밀번호 재설정 코드를
    보내는 곳**이다(`_send_reset_email`). 세션을 쥔 누군가가 조용히 갈아 끼우면 이후의
    「비밀번호 찾기」가 전부 그 사람에게 가고, 고객의 「내 기록 › 접속」에는 로그인·
    토큰 갱신만 서서 **언제 무엇이 바뀌었는지 물을 자리가 0곳**이었다.
    비밀번호 세 자리(조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)와 같은 꼴이라 같은 방식으로 적는다.

    ★값이 실제로 바뀐 회만 적는다(§178)★ 형식 오류(400)·중복(409)·사용자 없음(404)은
    `user.email` 을 한 글자도 안 바꾼 회라 줄을 남기지 않는다 — 「내 이메일이 바뀌었다」
    고 읽히면 안 된다. 같은 주소로 다시 저장한 회도 마찬가지다.
    """
    email = (data.new_email or "").strip().lower()
    # ★규칙을 한 벌로 모은다 (2026-10-03 · 조각 ᵈʳᵛ-ᵉᵐᶜʰᵍʳᵘˡᵉ)★ 종전에는 이 자리만
    #   제 정규식(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)을 들고 있었고 ★길이를 0번 봤다★.
    #   이메일을 쓰는 다섯 경로는 전부 `lead_spam_guard` 한 벌을 지난다 — 무료체험
    #   신청(`trial.py:435`) · 일반·앱 가입(`auth_service.py:61`) · 소셜
    #   (`social_auth.py:432`) · 홈페이지 SSO 둘(`gnuboard_sso.py:89` → `sso.py`).
    #   ★이 라우트 하나만 그 한 벌을 안 불렀다★ (grep 으로 셌다) — 그런데 이 자리는
    #   「메일이 영영 닿을 수 없는 회원」 이 주소를 고칠 수 있는 ★이 앱의 유일한
    #   화면★ 이다(PC 「👤 마이페이지」 › 「이메일 변경」 · 조각 ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ ⑷).
    #   ★100자를 안 보던 것이 서버 오류였다★ `users.email` 은 `String(100)`
    #   (`models.py:23`)인데 종전 정규식은 길이를 안 봐서 101자 이상이 그대로
    #   `db.commit()` 까지 갔다 ⇒ Postgres `value too long for character varying(100)`
    #   ⇒ 고객은 ★500 「서버 오류」★ 만 보고 주소를 영영 못 고쳤다.
    #   ★닿지 않는 주소가 박히던 것도 같이 막는다★ 느슨한 쪽이 통과시키던 것을
    #   한 벌은 거절한다 — `hong@gmail..com` · `hong@gmail.c` · `hong@gmail.c0m` ·
    #   `hong@-gmail.com` (넷 다 재서 적었다 · 추측 0건). 그 주소가 저장되면 비밀번호
    #   재설정 코드가 가는 곳이 그 주소라 ★돌아올 길이 0개★ 가 된다.
    #   ★새 어휘 0글자★ 세 문장 다 그 한 벌이 이미 가진 상수다(화면 `emailRule` 과
    #   계약 시험이 견주는 그 글자) · ★상태코드 0줄★ 종전처럼 400 이다(422 로 바꾸면
    #   PC 가 읽는 모양이 달라진다) · ★스팸 버킷에 세지 않는다★ `_count_block` 은
    #   「어느 **신청서**가 걸렸다」를 어드민에게 보여 주는 수이고 이 자리는 로그인한
    #   본인의 설정 변경이다 — 섞으면 가입 게이트 임계를 잘못 읽는다.
    if not lead_spam_guard.email_ok(email):
        _too_long = len(email) > lead_spam_guard.EMAIL_MAX_LEN
        raise HTTPException(
            status_code=400,
            detail=(
                f"{lead_spam_guard.EMAIL_TOO_LONG_NOTICE} {lead_spam_guard.EMAIL_WHY_NOTICE}"
                if _too_long
                else f"{lead_spam_guard.EMAIL_FORMAT_NOTICE} {lead_spam_guard.EMAIL_WHY_NOTICE}"
            ),
        )
    user = db.query(User).filter(User.id == current_user.id).first()
    if user is None:
        raise HTTPException(status_code=404, detail="사용자를 찾을 수 없습니다.")
    # ★대소문자를 같은 눈으로 센다 (2026-10-01 · 조각 ᵈʳᵛ-ʳᵉᵍᵉᵐᵈᵘᵖ)★ 입력은 위에서
    #   `.lower()` 했지만 **저장된 값은 소문자가 아니다** — `enforce_email` 은
    #   `value.strip()` 만 돌려준다(`lead_spam_guard:410`). 그래서 종전
    #   `User.email == email` 은 이미 있는 `Hong@Gmail.com` 을 **중복으로 못 봤고**,
    #   이 문을 지나면 한 주소에 계정이 둘 섰다. 그 뒤 이메일 로그인·비밀번호
    #   재설정은 대소문자를 무시하므로(`auth_service:152`·`:174`) **둘 중 아무 쪽**을
    #   집었다 — 재설정 코드가 남의 계정으로 가는 회가 생긴다.
    dup = (
        db.query(User)
        .filter(func.lower(User.email) == email, User.id != user.id)
        .first()
    )
    if dup is not None:
        raise HTTPException(status_code=409, detail="이미 사용 중인 이메일입니다.")
    unchanged = (user.email or "").strip().lower() == email
    user.email = email
    user.email_verified_at = None  # 변경 시 재인증 대상으로
    db.commit()
    logger.info(f"[account] 이메일 변경 uid={user.id}")
    # 실제로 주소가 갈린 회만 고객의 보안 화면에 줄을 세운다(best-effort — 기록 실패가
    # 이메일 변경을 막지 않는다. `_log_access` 가 예외를 삼킨다).
    if not unchanged:
        _log_access(request, "email_change", user_id=user.id)
    return {"ok": True, "email": email}


# ── #3 휴대폰 본인인증(가입 전 OTP) ────────────────────────────────────────────
def _norm_phone(p: str) -> str:
    return re.sub(r"[^0-9]", "", p or "")


def _is_phone_verified(db: Session, phone_norm: str, within_min: int = 30) -> bool:
    """최근 within_min 분 내 인증 완료된 phone 인지."""
    if not phone_norm:
        return False
    now = datetime.now(timezone.utc)
    pv = (db.query(PhoneVerification)
          .filter(PhoneVerification.phone == phone_norm, PhoneVerification.verified == True)  # noqa: E712
          .order_by(PhoneVerification.verified_at.desc()).first())
    if pv is None or pv.verified_at is None:
        return False
    va = pv.verified_at if pv.verified_at.tzinfo else pv.verified_at.replace(tzinfo=timezone.utc)
    return (now - va).total_seconds() <= within_min * 60


class PhoneVerifyRequest(BaseModel):
    phone: str


# ── 인증번호가 «안 나간 회» 에 고객에게 하는 말 ────────────────────────────────
#   ★provider 이름·env 키·실패 사유는 한 글자도 넣지 않는다★ 넣는 것은 «네 폰으로
#   갈 것이 없다» 는 사실 하나다 — 그것이 고객이 다음 행동을 고르는 데 드는 값이고,
#   인프라 구성은 고객이 알 일이 아니다(`sms_service` 머리주석).
#   ★user enumeration 은 여기서 위험이 아니다★ 이 라우트는 가입 **전**이라 계정을
#   조회하지 않는다 — 응답이 갈리는 것은 고객이 방금 적은 번호와 발송 결과뿐이다
#   (계정 존재로 갈리는 `password_reset.reset-by-phone` 과 다르다).
_SMS_SEND_FAILED_DETAIL = (
    "인증번호를 보내지 못했습니다. 잠시 후 다시 시도해 주세요. "
    "계속 안 되면 고객센터로 문의해 주세요."
)
#   mock(발송 수단 미설정)일 때만 다르게 말한다 — 이 경우 가입 게이트도 꺼져 있어
#   (`trial_signup` 의 `sms_service.is_configured()`) 고객은 **인증 없이 가입할 수
#   있다**. 「잠시 후 다시」는 이 회에 거짓이다 — 기다려도 영원히 안 온다.
_SMS_NOT_AVAILABLE_DETAIL = (
    "지금은 인증번호를 보낼 수 없습니다. 휴대폰 인증 없이 가입을 계속할 수 있습니다."
)
# 실발송이 일어난 수단 — `send_sms` 의 반환값 명세 그대로다(mock·failed 는 «안 나갔다»).
_SMS_SENT_OUTCOMES = ("aligo", "sens", "coolsms")


@router.post("/phone-verify/request", summary="휴대폰 본인인증 — 인증번호 SMS 발송")
def phone_verify_request(data: PhoneVerifyRequest, db: Session = Depends(get_db)):
    """가입 전 휴대폰 인증번호 발송. 60초 재요청 쿨다운. 코드는 bcrypt 해시로만 저장."""
    phone = _norm_phone(data.phone)
    if len(phone) < _PHONE_MIN_DIGITS:
        raise HTTPException(status_code=400, detail=_PHONE_INVALID_DETAIL)
    now = datetime.now(timezone.utc)
    recent = (db.query(PhoneVerification).filter(PhoneVerification.phone == phone)
              .order_by(PhoneVerification.created_at.desc()).first())
    if recent and recent.created_at:
        ca = recent.created_at if recent.created_at.tzinfo else recent.created_at.replace(tzinfo=timezone.utc)
        if (now - ca).total_seconds() < 60:
            raise HTTPException(status_code=429, detail="잠시 후 다시 시도하세요 (1분 간격).")
    # I-5: SMS 폭탄/과금 어뷰징 방지 — 번호당 24시간 발송 상한(예: 5회).
    day_ago = now - timedelta(hours=24)
    day_count = (db.query(PhoneVerification)
                 .filter(PhoneVerification.phone == phone, PhoneVerification.created_at >= day_ago).count())
    if day_count >= 5:
        raise HTTPException(status_code=429, detail="오늘 인증 요청 한도를 초과했습니다. 내일 다시 시도하세요.")
    # 자릿수는 ★아래 `confirm` 의 앞문과 같은 한 벌★ 이다 — 갈라질 자리를 0곳으로 둔다
    #   (값은 종전과 같다: `10 ** 6 == 1_000_000` · `:06d`)
    code = f"{secrets.randbelow(10 ** PHONE_VERIFY_CODE_LEN):0{PHONE_VERIFY_CODE_LEN}d}"
    pv = PhoneVerification(phone=phone, code_hash=get_password_hash(code),
                           expires_at=now + timedelta(minutes=5), verified=False, attempts=0)
    db.add(pv)
    db.commit()
    # ★★안 나간 회에 「보냈다」고 하지 않는다(§178)★★
    #   `send_sms` 는 실패를 **예외로 던지지 않고 반환값으로** 말한다
    #   ("mock" = 실발송 없음 · "failed" = 보내려다 실패). 종전에는 그 반환값을 버리고
    #   `{"ok": True}` 를 돌려줘서, 고객은 PC 가입 창에 열린 「인증번호 6자리」 칸을
    #   보며 오지 않는 문자를 기다렸다 — 그리고 [재발송] 을 눌러 60초 쿨다운과
    #   하루 5회 상한을 태운 끝에 「오늘 인증 요청 한도를 초과했습니다」를 읽었다.
    #   ★수단·사유는 서버 로그에만 남는다★ 응답에 들어가는 것은 위 두 문장 중 하나다.
    try:
        from app.services.sms_service import send_sms
        outcome = send_sms(phone, f"[핀큐AI] 인증번호 {code} · 5분 내 입력하세요.")
    except Exception:  # noqa: BLE001 — 코드값은 절대 응답에 넣지 않음
        logger.warning("[phone-verify] SMS 발송 실패 phone=%s***", phone[:3])
        outcome = "failed"
    if outcome not in _SMS_SENT_OUTCOMES:
        logger.warning("[phone-verify] 인증번호 미발송 outcome=%s phone=%s***", outcome, phone[:3])
        # ★쿨다운·하루 상한은 한 줄도 건드리지 않는다★ 위 `pv` 를 그대로 둔다 —
        #   그 두 수는 SMS 폭탄·과금 어뷰징 막이(I-5)라 «안 나간 회를 빼 줄지» 는
        #   사람이 정할 몫이다(BACKLOG `ᵈʳᵛ-ᵖʰᵛˢⁿᵈᵒᵏ¹`). 이 조각은 거짓말만 없앤다.
        raise HTTPException(
            status_code=503,
            detail=(_SMS_NOT_AVAILABLE_DETAIL if outcome == "mock" else _SMS_SEND_FAILED_DETAIL),
        )
    return {"ok": True, "resend_after": 60}


class PhoneVerifyConfirm(BaseModel):
    phone: str
    code: str


@router.post("/phone-verify/confirm", summary="휴대폰 본인인증 — 인증번호 확인")
def phone_verify_confirm(data: PhoneVerifyConfirm, db: Session = Depends(get_db)):
    phone = _norm_phone(data.phone)
    code = (data.code or "").strip()

    # ★★맞을 수가 없는 꼴은 ⟪남은 기회를 깎지 않는다⟫★★
    #   위 `request` 가 내는 인증번호는 언제나 ASCII 숫자 여섯 자
    #   (`f"{secrets.randbelow(1_000_000):06d}"`)다. 그 꼴이 아닌 값은 아래 해시
    #   대조에서 ★떨어질 수밖에 없는데★, 종전에는 그 회마다 `pv.attempts` 가 하나씩
    #   차서 ⟪다섯이면 그 인증번호가 죽었다⟫(429 「시도 횟수를 초과했습니다」).
    #   빠져나갈 문인 재발송에도 60초 쿨다운 + 하루 5회 상한이 걸려 있어, 토막 값
    #   다섯 번 + 재발송 다섯 번이면 ★그 번호로는 그날 가입을 못 했다★.
    #   폰·PC 가입 창은 이 꼴을 앞에서 세지만(`signupVerifyCodeRule`) ★배포된
    #   APK(1.0.6)·구버전 앱·직접 호출은 그 앞문을 지나지 않는다★ — 그래서 서버도 센다.
    #   ★추측 공격은 종전과 같이 깎인다★ 여섯 자 숫자인 값의 처리는 한 글자도 안 바뀐다.
    #   ★이 판정은 DB 를 0번 본다★ — 이 번호의 인증 요청 유무를 밝히지 않는다
    #   (종전 「인증 요청을 먼저 진행하세요.」 로 갈리던 자리보다 ★덜 말한다★).
    if not _phone_code_looks_issued(code):
        raise HTTPException(status_code=400, detail=_PHONE_VERIFY_CODE_SHAPE_FAULT)

    # ★★꼴이 어긋난 번호를 ⟪인증 요청을 먼저 진행하세요⟫ 로 돌려보내지 않는다★★
    #   ①요청(`phone_verify_request`)은 2026-07 부터 이 앞문을 갖는데 ②확인은
    #   ★그 문이 0개★ 였다 — `0101234`·빈 칸이 들어오면 조용히 아래 조회를 빗겨 나가
    #   `pv is None` 으로 떨어져 「인증 요청을 먼저 진행하세요.」 를 냈다. ★거짓이다★
    #   그 고객은 ⟪요청을 했다⟫ — 번호를 덜 적었을 뿐이다. 그 말을 읽은 고객은
    #   [인증번호 받기] 를 다시 눌러 60초 쿨다운과 하루 5회 상한을 태웠고, 끝에
    #   「오늘 인증 요청 한도를 초과했습니다」 를 만나 ★그날 가입을 못 했다★.
    #   ★이 문을 두드리는 쪽은 ⟪구버전 APK(1.0.6)·직접 호출⟫ 이다 — 세었다★
    #   두 앱의 ②는 ⟪코드만⟫ 보지만(`signupVerifyConfirmEnabled`) ⟪번호를 고치면
    #   단계가 되돌아⟫ 코드 칸이 닫힌다(PC `TrialSignupModal.tsx:318`
    #   `setCodeSent(false)` → `:348` `codeSent && …` · 폰 `signup.tsx:189`
    #   `setVerifyStage('idle')` → `:459` `verify.codeOpen`) ⇒ ★지금 두 앱에서는
    #   이 회가 안 난다★(그래서 이 조각은 앱을 ★0파일★ 바꿨다). 형제 둘
    #   (`6bbfe9012` 휴대폰 ②확인 · `dafe3c7d1` 이메일 ②확정)과 ★같은 셈★ 이다.
    #   ★잃는 것이 0개다★ 이 가름이 잡는 회는 종전에도 ⟪전부 400⟫ 이었다 —
    #   10자리 미만 번호로는 `request` 가 `PhoneVerification` 을 ★만들 수조차 없어★
    #   (바로 위 `len(phone) < _PHONE_MIN_DIGITS`) 조회가 언제나 빈손이다 ⇒
    #   달라지는 것은 ★문장 하나★ 다. 10자리 이상인 회의 처리는 한 글자도 안 바뀐다.
    #   ★이 판정은 DB 를 0번 본다★ — 이 번호의 인증 요청 유무를 밝히지 않는다
    #   (enumeration 0줄). ★남은 기회를 깎지 않는다★ 증가는 아래 `pv` 를 찾은
    #   뒤에만 있다(소스로 셌다) — 그 성질을 그대로 지킨다(시험이 센다).
    #   ★자릿수만 본다★ 형식 판정(011·016·02)은 사람이 정할 몫이라 0줄이다.
    if len(phone) < _PHONE_MIN_DIGITS:
        raise HTTPException(status_code=400, detail=_PHONE_INVALID_DETAIL)

    now = datetime.now(timezone.utc)
    pv = (db.query(PhoneVerification)
          .filter(PhoneVerification.phone == phone, PhoneVerification.verified == False)  # noqa: E712
          .order_by(PhoneVerification.created_at.desc()).first())
    if pv is None:
        raise HTTPException(status_code=400, detail="인증 요청을 먼저 진행하세요.")
    exp = pv.expires_at if pv.expires_at.tzinfo else pv.expires_at.replace(tzinfo=timezone.utc)
    if now > exp:
        raise HTTPException(status_code=400, detail="인증번호가 만료되었습니다. 다시 요청하세요.")
    if (pv.attempts or 0) >= 5:
        raise HTTPException(status_code=429, detail="시도 횟수를 초과했습니다. 다시 요청하세요.")
    pv.attempts = (pv.attempts or 0) + 1
    if not verify_password(code, pv.code_hash):
        db.commit()
        raise HTTPException(status_code=400, detail="인증번호가 일치하지 않습니다.")
    pv.verified = True
    pv.verified_at = now
    db.commit()
    return {"ok": True, "verified": True}
