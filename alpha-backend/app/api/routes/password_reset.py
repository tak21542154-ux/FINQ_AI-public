"""비밀번호 재설정 라우트 (2026-07).

이메일로 6자리 재설정 코드를 발급받아 새 비밀번호를 설정한다.

엔드포인트:
    POST /api/auth/password/reset-request  {email}
        → 사용자 유무와 무관하게 동일 응답 (user enumeration 방지).
          존재하면 6자리 코드 생성·해시 저장·15분 만료·이메일 발송.
          ★이메일 대소문자를 가리지 않는다★ 로그인(`resolve_login_user`)이 이미
          그러하므로 맞췄다 — 「로그인은 되는 주소로 재설정은 안 되는」 비대칭을 없앴다.
          ★꼴이 ⟪찾을 수조차 없는⟫ 주소는 400 으로 되돌린다★ 빈 칸·100자 초과·
          형식 어긋남 — 등록 여부는 여전히 말하지 않는다(`_reset_email_fault`).
    POST /api/auth/password/reset-confirm  {email, code, new_password}
        → 코드 해시 대조 + 만료 + 시도횟수(5회 초과 잠금) 검증 후 비밀번호 갱신.
          ★꼴이 ⟪찾을 수조차 없는⟫ 주소는 400 으로 되돌린다★ ①요청과 ★같은 한 벌★
          이다(`_reset_email_fault`) — 등록 여부는 여전히 말하지 않고, 남은 기회도
          깎지 않는다.
    POST /api/auth/password/reset-by-phone/request  {username, phone}
        → 무료체험은 실이메일이 없을 수 있으므로(선택 입력) 가입 시 필수로 받은
          휴대폰 번호로 본인확인. ★`username` 칸은 아이디 **또는 이메일**을 받는다★
          — 홈페이지로 가입한 고객은 아이디를 고른 적이 없다(서버가 짓는다).
          휴대폰 번호는 **여전히 일치해야** 하고 SMS 인증번호도 그대로 필요하다.
          아이디+휴대폰 일치 시에만 6자리 인증번호를
          생성(bcrypt 해시·5분 만료)해 SMS 발송. ★일치 여부와 무관하게 동일
          응답★ (enumeration 방지). 재요청 쿨다운 60초(SMS 과금 폭탄 방지).
          ★꼴이 ⟪찾을 수조차 없는⟫ 번호·빈 아이디는 400 으로 되돌린다★ 아홉 자리
          미만·빈 칸 — 일치 여부는 여전히 말하지 않는다(`_reset_phone_fault`).
    POST /api/auth/password/reset-by-phone/confirm  {username, phone, code, new_password}
        → 인증번호 해시 대조 + 만료 + 시도제한(5회) 통과 시 비밀번호 갱신.
          ★꼴이 ⟪찾을 수조차 없는⟫ 번호·빈 아이디는 400 으로 되돌린다★ ①요청과
          ★같은 한 벌·같은 수★ 다(`_reset_phone_fault` · `RESET_PHONE_MIN_DIGITS`)
          — 일치 여부는 여전히 말하지 않고, 남은 기회도 깎지 않는다.
    POST /api/auth/password/reset-by-phone  (구버전 단일단계)
        → 410 Gone — 아이디+휴대폰만으로 즉시 재설정하던 방식은 보안 강화로 중단.
    POST /api/auth/password/change  {current_password, new_password}  [JWT]
        → 로그인 사용자의 비밀번호 변경 (현재 비밀번호 확인 필수).

보안 원칙:
    - 재설정 코드/인증번호는 bcrypt 해시로만 저장 (평문 금지).
    - 코드 수명: 이메일 15분 / SMS 5분, tz-aware(UTC).
    - 실패 시도 5회 초과 시 잠금 → 재요청 필요.
    - 이메일/아이디 존재 여부를 응답으로 노출하지 않는다.
    - 발송 결과(sendgrid/smtp/aligo/sens/coolsms/mock)를 정직하게 로깅
      (성공 위장 금지, §178). 발송 수단은 서버 로그에만 — 응답 노출 금지.
"""
from __future__ import annotations

import os
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User, TrialRegistration
from app.core.security import get_password_hash
from app.services.auth_service import resolve_login_user, resolve_user_by_email
from app.services import lead_spam_guard

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth/password", tags=["비밀번호 재설정"])


def _log_access(request: Request | None, event: str, *, user_id=None) -> None:
    """접속 로그(AccessLog) 1행 기록 — best-effort.

    ★왜 생겼나(2026-09-30 · 조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)★ 「내 기록 › 접속」은 **보안 화면**이고,
    그 화면이 고객에게 시키는 일이 바로 「모르는 기기나 「로그인 실패」가 이어진다면
    비밀번호를 바꾸세요」다(`accessLogView.ACCESS_LOG_INTRO_LINES` · 그 자리에
    [비밀번호 변경] 손잡이까지 있다). 그런데 **그 일을 한 기록이 한 줄도 안 남았다** —
    실측(추측 0건): 비밀번호를 실제로 갈아 끼우는 세 자리(`reset_confirm` ·
    `reset_by_phone_confirm` · `change_password`) 전부 `record_access` 호출 **0건**
    (`git grep -c record_access password_reset.py` → 0). 그래서 탈취자가 코드·SMS 로
    비밀번호를 **재설정해 버려도** 고객의 접속 기록에는 그 흔적이 0건이고, 본인이
    바꾼 회차조차 「내가 언제 바꿨지」에 답할 자리가 없었다.
    `VALID_EVENTS` 는 이미 `password_reset` 을 받고 두 기기 이름표도 이미 있다
    (`accessEventLabel` — PC·폰 둘 다 「비밀번호 재설정」) — **적는 쪽만 없었다.**

    ★기록 실패가 비밀번호 변경 흐름을 절대 막지 않는다★ auth.py `_log_access` 와 같은
    모양으로 전부 삼킨다. 원문 IP 는 저장되지 않고 해시+앞2옥텟만 남는다.
    """
    try:
        from app.api.routes.access_logs import record_access_from_request
        record_access_from_request(request, event=event, user_id=user_id)
    except Exception:  # noqa: BLE001 — 접속 로그 기록이 비밀번호 변경을 깨선 안 된다
        pass


# ─── 설정 ─────────────────────────────────────────────────────────────────────
RESET_CODE_TTL_MINUTES = 15   # 이메일 코드 수명
MAX_RESET_ATTEMPTS = 5        # 이 횟수 초과 시 잠금
MIN_PASSWORD_LENGTH = 4       # 기존 auth 규칙(trial_signup)과 동일
PHONE_CODE_TTL_MINUTES = 5          # SMS 인증번호 수명
PHONE_RESEND_COOLDOWN_SEC = 60      # SMS 인증번호 재요청 최소 간격 (과금 폭탄 방지)
PHONE_LOCK_MINUTES = 15             # 전용 카운터 5회 누적 실패 시 잠금 시간

# user enumeration 방지 — 사용자 유무와 무관한 동일 응답
_GENERIC_REQUEST_MESSAGE = "등록된 이메일이면 재설정 코드를 보냈습니다"

RESET_CODE_LEN = 6            # `_new_code()` 가 내는 자릿수 — 앞문이 이 수로 센다

# ★맞을 수가 없는 꼴은 ⟪남은 기회를 깎지 않는다⟫★
#   `_new_code()` 는 언제나 ASCII 숫자 여섯 자(`:06d`)다. 그 꼴이 아닌 값은 해시
#   대조에서 떨어질 수밖에 없는데, 종전에는 그 회마다 `reset_attempts`(이메일)·
#   `phone_verify_attempts`·`phone_reset_attempts`(휴대폰)가 하나씩 차서 ★다섯이면
#   고객이 막혔다★(휴대폰은 15분 잠금까지 걸렸다). PC·폰 앱은 이 꼴을 앞에서 세지만
#   (`passwordResetCodeRule.resetCodeLooksIssued`) ★배포된 APK(1.0.6)·구버전 앱·
#   직접 호출은 그 앞문을 지나지 않는다★ — 그래서 서버도 같은 수로 센다.
#   ★추측 공격은 종전과 같이 깎인다★ 여섯 자 숫자인 값의 처리는 한 글자도 안 달라졌다.
_CODE_SHAPE_RE = re.compile(rf"^[0-9]{{{RESET_CODE_LEN}}}$")
# 글자는 앱이 이미 쓰는 그 둘 그대로다 (새 어휘 0단어 —
#   PC `RESET_CODE_SHAPE_NOTICE`·`SMS_CODE_FAULT`)
_EMAIL_CODE_SHAPE_FAULT = f"이메일로 받은 코드 {RESET_CODE_LEN}자리를 입력해주세요."
_PHONE_CODE_SHAPE_FAULT = f"SMS로 받은 인증번호 {RESET_CODE_LEN}자리를 입력해주세요."


def _code_looks_issued(code: str) -> bool:
    """서버가 맞다고 할 수 있는 꼴인가 — ASCII 숫자 여섯 자.

    `str.isdigit()` 로 세면 전각 숫자(`１２３４５６`)·한자 숫자까지 True 라 ★맞을 수
    없는 값을 통과시킨다★ — 그래서 `[0-9]` 로만 센다(PC `resetCodeLooksIssued` 와
    같은 잣대다).
    """
    return bool(_CODE_SHAPE_RE.match((code or "").strip()))


# ★꼴이 ⟪서버가 찾을 수조차 없는⟫ 주소는 ⟪보냈습니다⟫ 로 넘기지 않는다★
#   이 라우트는 user enumeration 방지로 ★찾든 못 찾든 같은 200★ 을 낸다. 그래서
#   `hong@gmail..com`·`hong@gmail.c`·`hong@gmail.c0m`·`hong@-gmail.com`·101자
#   주소처럼 ⟪DB 에 있을 수 없는 꼴⟫ 이 들어와도 「등록된 이메일이면 재설정 코드를
#   보냈습니다」 가 떠서 ★고객은 영영 오지 않는 메일을 기다리며 코드 칸 앞에 앉았다★
#   (101자 이상은 더 분명하다 — `users.email` 은 `String(100)` 이라 그 주소는
#   존재할 수조차 없다). PC·폰 앱은 2026-10-03 부터 이 꼴을 앞에서 세지만
#   (`passwordResetEmailRule`·`passwordResetForm`) ★배포된 APK(1.0.6)·구버전 앱·
#   직접 호출은 그 앞문을 지나지 않는다★ — 그래서 서버도 같은 잣대로 센다.
#   ★enumeration 은 한 줄도 안 건드렸다★ 막는 것은 ⟪꼴⟫ 뿐이고 등록 여부는 여전히
#   말하지 않는다 — 꼴이 멀쩡한 주소의 처리는 한 글자도 안 달라졌다.
#   ★새 잣대 0개★ 판정은 제품 한 벌(`lead_spam_guard.email_ok` = 화면
#   `emailRule.emailOk`)이고, 글자는 그 한 벌의 상수 + PC
#   `RESET_EMAIL_WHY_NOTICE`·`RESET_EMAIL_BLANK_FAULT` 그대로다(새 어휘 0단어).
_RESET_EMAIL_WHY_NOTICE = "이 주소로 재설정 코드가 갑니다."
_RESET_EMAIL_BLANK_FAULT = "올바른 이메일 주소를 입력해주세요."


def _reset_email_fault(email: str) -> str | None:
    """이 주소로는 코드를 보낼 수조차 없는가 — 막을 말이 있으면 그 말, 없으면 `None`.

    PC `passwordResetEmailFault` 와 ★같은 갈래 셋★ 이다(빈 칸 · 100자 초과 · 꼴).
    오타 도메인(`gmail.con`)·자리채움 주소(`…@trial.alpha.local`)는 ★통과한다★ —
    형식은 맞고, 닿는지는 보내 봐야 안다(§178 · 모르면 지어내지 않는다).
    """
    v = (email or "").strip()
    if not v:
        return _RESET_EMAIL_BLANK_FAULT
    if lead_spam_guard.email_ok(v):
        return None
    if len(v) > lead_spam_guard.EMAIL_MAX_LEN:
        return f"{lead_spam_guard.EMAIL_TOO_LONG_NOTICE} {_RESET_EMAIL_WHY_NOTICE}"
    return f"{lead_spam_guard.EMAIL_FORMAT_NOTICE} {_RESET_EMAIL_WHY_NOTICE}"


# ★꼴이 ⟪서버가 찾을 수조차 없는⟫ 번호는 ⟪발송했습니다⟫ 로 넘기지 않는다★
#   바로 위 `_reset_email_fault` 와 ★같은 병이 휴대폰 갈래에 남아 있었다★ — 그리고
#   이쪽이 더 아프다 :: 이 창(`PasswordResetModal`)이 열리는 ★기본 탭이 휴대폰★ 이고
#   (`useState<Method>('phone')`), 무료체험 가입은 이메일이 선택이라 ⟪이메일 탭이
#   없는 고객⟫ 에게는 이 문이 ★돌아올 유일한 문★ 이다.
#   종전에는 `010`·빈 칸처럼 ⟪아홉 자리도 안 되는⟫ 번호가 들어와도 라우트가 조용히
#   `if … len(phone_in) >= 9 …` 를 빗겨 나가 「등록된 정보와 일치하면 인증번호를
#   발송했습니다」 를 냈다(enumeration 방지로 ★찾든 못 찾든 같은 200★ 이다) ⇒
#   ★고객은 영영 오지 않는 SMS 를 기다리며 인증번호 칸 앞에 앉았다★. 60초 쿨다운
#   안내까지 같이 읽으니 「조금 더 기다리면 온다」 로 읽힌다.
#   PC·폰 앱은 2026-10-03 부터 이 자릿수를 앞에서 센다(`passwordResetPhoneRule` ·
#   폰 `passwordResetForm`) — 그러나 ★배포된 APK(1.0.6)·구버전 PC·직접 호출은 그
#   앞문을 지나지 않는다★(앞 조각 `ᵈʳᵛ-ʳˢᵗᵉᵐˢʰᵖ`·`ᵈʳᵛ-ᵖʰᵛᶜᵈˢʰᵖ` 와 같은 까닭이다).
#   ★enumeration 은 한 줄도 안 건드렸다★ 막는 것은 ⟪꼴⟫ 뿐이고(계정을 0번 본다)
#   꼴이 멀쩡한 번호의 처리는 한 글자도 안 달라졌다 — 불일치·잠금·쿨다운은 종전의
#   그 같은 200 이다.
#   ★자릿수를 ⟪조이지 않았다⟫ — 9 그대로다(10 이 아니다)★ 가입 칸은 10 을 요구하지만
#   그것은 ⟪SMS 인증을 받을 수 있는가⟫ 의 문이고, 이 문은 ⟪9자리로 박힌 옛 회원⟫,
#   즉 이 창이 있어야 하는 바로 그 고객의 문이다(PC `passwordResetPhoneRule` 머리말이
#   그 까닭을 적어 두었다 · §178).
#   ★새 어휘 0단어★ 글자는 두 앱이 이미 쓰는 그 둘 그대로다
#   (PC `passwordResetPhoneRule.RESET_PHONE_FAULT` = 폰 `passwordResetForm.
#   RESET_PHONE_FAULT` · PC `loginIdInput.RESET_ID_BLANK_NOTE`).
RESET_PHONE_MIN_DIGITS = 9    # 서버가 재설정 요청을 들여다보는 최소 자릿수
_RESET_PHONE_FAULT = "가입 시 입력한 휴대폰 번호를 정확히 입력해주세요."
_RESET_ID_BLANK_NOTE = "아이디(또는 이메일)를 입력해주세요."


def _reset_phone_fault(username: str, phone: str) -> str | None:
    """이 번호로는 인증번호를 보낼 수조차 없는가 — 막을 말이 있으면 그 말, 없으면 `None`.

    PC `passwordResetPhoneFault` 와 ★같은 갈래 둘·같은 순서★ 다(아이디 빈 칸이 먼저,
    그다음 자릿수). ★형식(011·016·02)은 보지 않는다★ — 9자리 이상은 종전 그대로
    지나간다. 그 번호가 ⟪이 계정의 번호인가⟫ 는 이 함수가 알 수 없고(enumeration
    방지), 모르는 것은 말하지 않는다(§178).
    """
    if not (username or "").strip():
        return _RESET_ID_BLANK_NOTE
    if len(_digits(phone)) < RESET_PHONE_MIN_DIGITS:
        return _RESET_PHONE_FAULT
    return None


# ─── 요청 스키마 ──────────────────────────────────────────────────────────────
class ResetRequest(BaseModel):
    email: str


class ResetConfirm(BaseModel):
    email: str
    code: str
    new_password: str


class ResetByPhoneRequest(BaseModel):
    username: str
    phone: str


class ResetByPhoneConfirm(BaseModel):
    username: str
    phone: str
    code: str
    new_password: str


class PasswordChange(BaseModel):
    current_password: str
    new_password: str


def _digits(v: str) -> str:
    """휴대폰 번호 비교용 정규화 — 숫자만 남긴다 (010-1234-5678 == 01012345678)."""
    return re.sub(r"\D", "", v or "")


# ─── 코드 생성/발송 ───────────────────────────────────────────────────────────
def _new_code() -> str:
    """6자리 숫자 재설정 코드 (앞자리 0 포함)."""
    return f"{secrets.randbelow(1_000_000):06d}"


def _send_reset_email(to_email: str, name: str, code: str) -> str:
    """SendGrid → SMTP → mock 순서로 재설정 코드 발송.

    email_verification._send_email 패턴 재사용. 실제 발송은 자격증명이
    있을 때만 이뤄지며, 발송 수단을 정직하게 반환한다(성공 위장 없음).

    Returns:
        "sendgrid" | "smtp" | "mock"
    """
    subject = "[핀큐AI] 비밀번호 재설정 코드"
    html = _reset_email_html(name, code)

    # SendGrid 시도
    sg_key = os.getenv("SENDGRID_API_KEY", "")
    if sg_key:
        try:
            from app.services.notification_service import _sendgrid_send
            if _sendgrid_send(to_email, subject, html):
                logger.info("[password-reset] sendgrid 발송 성공 → %s", to_email)
                return "sendgrid"
        except Exception as e:  # noqa: BLE001
            logger.warning("[password-reset] sendgrid 실패: %s", e)

    # SMTP fallback
    smtp_host = os.getenv("SMTP_HOST", "")
    if smtp_host:
        try:
            import smtplib
            from email.mime.text import MIMEText
            msg = MIMEText(html, "html", "utf-8")
            msg["Subject"] = subject
            msg["From"] = os.getenv("SMTP_FROM", "noreply@alphasystem.kr")
            msg["To"] = to_email
            with smtplib.SMTP(smtp_host, int(os.getenv("SMTP_PORT", "587"))) as srv:
                srv.starttls()
                smtp_user = os.getenv("SMTP_USER", "")
                if smtp_user:
                    srv.login(smtp_user, os.getenv("SMTP_PASSWORD", ""))
                srv.send_message(msg)
            logger.info("[password-reset] smtp 발송 성공 → %s", to_email)
            return "smtp"
        except Exception as e:  # noqa: BLE001
            logger.warning("[password-reset] smtp 실패: %s", e)

    # Mock — 성공 위장 아님(발송 수단이 mock 임을 명시).
    #   ★보안★ 과거엔 **재설정 코드를 평문으로 로그에 남겼다.** SendGrid/SMTP 가
    #   미설정이면 이 경로를 타므로, 운영에서 메일 발송이 안 붙어 있으면 모든
    #   비밀번호 재설정 코드가 서버 로그에 쌓인다 — 로그 열람 권한만 있으면
    #   임의 계정의 코드를 읽어 **계정 탈취**가 가능했다.
    #   기본은 코드 미기록. 로컬 개발에서만 ALPHA_LOG_AUTH_CODES=1 로 켠다.
    if os.getenv("ALPHA_LOG_AUTH_CODES", "").strip() in ("1", "true", "TRUE", "yes"):
        logger.info("[password-reset] MOCK — %s 에게 발송할 재설정 코드: %s", to_email, code)
    else:
        logger.info(
            "[password-reset] MOCK — %s 에게 발송할 재설정 코드 생성됨 "
            "(코드 미기록 — 유출 방지. 로컬 확인은 ALPHA_LOG_AUTH_CODES=1)",
            to_email,
        )
    return "mock"


def _reset_email_html(name: str, code: str) -> str:
    return f"""
<html>
<body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
  <h2 style="color:#FF231F;">핀큐AI 비밀번호 재설정</h2>
  <p>{name} 님, 아래 코드를 입력하여 비밀번호를 재설정하세요. (유효시간 {RESET_CODE_TTL_MINUTES}분)</p>
  <p style="text-align:center;margin:30px 0;">
    <span style="display:inline-block;background:#2a2a4a;color:#fff;font-size:28px;
                 letter-spacing:8px;padding:16px 32px;border-radius:8px;font-weight:bold;">
      {code}
    </span>
  </p>
  <hr style="border:0;border-top:1px solid #eee;margin:30px 0;">
  <p style="font-size:11px;color:#aaa;">
    본인이 요청하지 않았다면 이 메일을 무시하세요. {RESET_CODE_TTL_MINUTES}분 후 코드가 자동 만료됩니다.
  </p>
</body>
</html>
"""


# ─── 엔드포인트 ───────────────────────────────────────────────────────────────
@router.post("/reset-request", summary="비밀번호 재설정 코드 요청")
def reset_request(data: ResetRequest, request: Request, db: Session = Depends(get_db)):
    """이메일로 6자리 재설정 코드를 발송한다.

    ★user enumeration 방지: 이메일 등록 여부와 무관하게 동일 응답★
    사용자가 존재할 때만 코드를 생성·해시 저장·발송한다.

    ★접속 기록을 남긴다(2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ)★ 여기까지 `_log_access` 호출이
    **0건**이었다 — 남긴 것은 고객이 볼 수 없는 `logger.info` 한 줄뿐이다. 그런데
    「내 기록 › 접속」에 서던 `password_reset` 은 코드를 **맞혀 비밀번호를 바꾼 회**만
    적는다(`reset_confirm`). 즉 탈취자가 코드를 요청해 놓고 못 맞히면 고객의 보안
    화면에는 **한 줄도 남지 않았다** — 그것이야말로 「누군가 내 계정을 노린다」의
    가장 이른 신호인데 물을 자리가 0곳이었다.

    ★enumeration 은 그대로다(§178)★ 응답은 한 글자도 안 바뀐다. 줄이 서는 곳은
    **그 계정 본인의 기록**이고 요청자는 그것을 볼 수 없다.

    ★코드가 실제로 나간 회만 적는다(§178)★ 미등록 이메일은 `user` 가 없어 적을
    대상 자체가 없다 — 없는 계정의 기록을 지어내지 않는다.
    """
    from fastapi import HTTPException  # 지역 import — 라우트 로컬 사용

    email = (data.email or "").strip()
    # ★꼴이 어긋난 주소는 ⟪보냈습니다⟫ 로 넘기지 않는다★ (위 `_reset_email_fault` 머리말)
    #   이 판정은 계정을 ★0번 본다★(DB 조회 전이다) — enumeration 은 종전 그대로다.
    _fault = _reset_email_fault(email)
    if _fault is not None:
        raise HTTPException(status_code=400, detail=_fault)

    user = resolve_user_by_email(db, email)

    if user is not None:
        code = _new_code()
        now = datetime.now(timezone.utc)
        user.reset_code_hash = get_password_hash(code)
        user.reset_code_expires = now + timedelta(minutes=RESET_CODE_TTL_MINUTES)
        user.reset_attempts = 0
        db.commit()

        method = _send_reset_email(user.email, user.full_name or user.username, code)
        logger.info(
            "[password-reset] 코드 발급 uid=%s send_method=%s expires=%s",
            user.id, method, user.reset_code_expires.isoformat(),
        )
        # 코드가 실제로 나간 회만 고객의 보안 화면에 줄을 세운다(best-effort —
        # 기록 실패가 재설정 흐름을 막지 않는다. `_log_access` 가 예외를 삼킨다).
        _log_access(request, "password_reset_request", user_id=user.id)
    else:
        # 존재하지 않는 이메일 — 아무 것도 하지 않지만 동일 응답을 반환한다.
        logger.info("[password-reset] 미등록 이메일 요청 (동일 응답 반환)")

    return {"ok": True, "message": _GENERIC_REQUEST_MESSAGE}


@router.post("/reset-confirm", summary="비밀번호 재설정 확정")
def reset_confirm(data: ResetConfirm, request: Request, db: Session = Depends(get_db)):
    """코드 검증 후 새 비밀번호를 설정한다.

    검증: 코드 해시 대조 + 만료(15분) + 시도횟수(5회 초과 잠금).
    실패는 정직한 오류를 반환한다(성공 위장 없음, §178).
    """
    from fastapi import HTTPException  # 지역 import — 라우트 로컬 사용

    email = (data.email or "").strip()
    new_password = data.new_password or ""

    # 새 비밀번호 최소 길이 (기존 auth 규칙과 동일)
    if len(new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(400, f"비밀번호는 {MIN_PASSWORD_LENGTH}자 이상 입력해주세요.")

    # ★꼴이 어긋난 코드는 ⟪기회를 깎지 않고⟫ 되돌린다★ (위 `_code_looks_issued` 머리말)
    #   enumeration 은 종전과 같다 — 이 판정은 계정을 ★0번 본다★(DB 조회 전이다).
    if not _code_looks_issued(data.code or ""):
        raise HTTPException(400, _EMAIL_CODE_SHAPE_FAULT)

    # ★꼴이 어긋난 주소를 ⟪코드가 틀렸다⟫ 로 넘기지 않는다★
    #   ①요청(`reset_request`)은 2026-10-16(`ᵈʳᵛ-ʳˢᵗᵉᵐˢʰᵖ`)부터 이 앞문을 갖는데
    #   ②확정은 ★그 문이 0개★ 였다 — `hong@gmail..com`·빈 칸·101자 주소가 들어오면
    #   조용히 `resolve_user_by_email` 로 가 `user is None` 으로 떨어져 「재설정
    #   코드가 올바르지 않거나 만료되었습니다」 를 냈다. 거짓은 아니지만 ⟪주소를
    #   한 글자 잘못 쳤을 뿐⟫ 인 고객이 그 말을 「코드가 잘못 왔다」 로 읽고 코드를
    #   다시 요청하기를 되풀이한다 — ★그 길로는 영영 못 바꾼다★(그 주소는 `users.email`
    #   이 `String(100)` 이라 DB 에 존재할 수조차 없다).
    #   ★휴대폰 ②확인과 같은 병이고 같은 꿰맴이다★(`6bbfe9012` · `_reset_phone_fault`).
    #   ★잃는 것이 0개다★ 이 가름이 잡는 회는 종전에도 ⟪전부 400⟫ 이었다
    #   (`resolve_user_by_email` 이 못 찾는다) ⇒ 달라지는 것은 ★문장 하나★ 다.
    #   꼴이 멀쩡한 주소의 처리는 한 글자도 안 바뀐다.
    #   ★enumeration 0줄★ 이 판정은 계정을 ★0번 본다★(`resolve_user_by_email` 앞이다) —
    #   미등록 주소에도 같은 400 이 난다.
    #   ★남은 기회를 깎지 않는다★ 종전에도 이 회는 `reset_attempts` 를 0번 올렸고
    #   `reset_code_hash` 를 0번 건드렸다(증가는 아래 해시 대조 뒤에만 있다) —
    #   그 성질을 그대로 지킨다(시험이 센다).
    _fault = _reset_email_fault(email)
    if _fault is not None:
        raise HTTPException(400, _fault)

    user = resolve_user_by_email(db, email)

    # 유효한 재설정 진행 건이 없으면(사용자 없음/코드 미발급) 동일한 무효 코드 오류.
    # (enumeration 방지: 사용자 유무를 구분하지 않는 일반 오류 메시지)
    if user is None or not user.reset_code_hash or user.reset_code_expires is None:
        raise HTTPException(400, "재설정 코드가 올바르지 않거나 만료되었습니다.")

    # 시도횟수 초과 잠금 확인 (검증 전에 먼저)
    if (user.reset_attempts or 0) >= MAX_RESET_ATTEMPTS:
        raise HTTPException(429, "재설정 시도 횟수를 초과했습니다. 코드를 다시 요청해주세요.")

    # 만료 확인 (tz-aware 보정 — DB naive 대비)
    now = datetime.now(timezone.utc)
    expires = user.reset_code_expires
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if now > expires:
        raise HTTPException(400, "재설정 코드가 만료되었습니다. 다시 요청해주세요.")

    # 코드 해시 대조
    from app.core.security import verify_password
    if not verify_password((data.code or "").strip(), user.reset_code_hash):
        user.reset_attempts = (user.reset_attempts or 0) + 1
        db.commit()
        remaining = MAX_RESET_ATTEMPTS - user.reset_attempts
        if remaining <= 0:
            raise HTTPException(429, "재설정 시도 횟수를 초과했습니다. 코드를 다시 요청해주세요.")
        raise HTTPException(400, "재설정 코드가 올바르지 않습니다.")

    # 통과 → 비밀번호 갱신 + reset 필드 초기화
    user.hashed_password = get_password_hash(new_password)
    user.reset_code_hash = None
    user.reset_code_expires = None
    user.reset_attempts = 0
    # 잠긴 로그인 상태였다면 함께 해제 (재설정으로 본인 확인 완료)
    user.login_fail_count = 0
    user.locked_until = None
    # 토큰버전 증가 → 탈취자가 보유한 기존 access/refresh 토큰 폐기
    user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
    db.commit()

    logger.info("[password-reset] 비밀번호 갱신 완료 uid=%s", user.id)
    # 접속 기록에 남긴다 — 탈취자가 이메일 코드로 재설정해도 고객이 볼 수 있어야 한다.
    _log_access(request, "password_reset", user_id=user.id)
    return {"ok": True, "message": "비밀번호가 재설정되었습니다. 새 비밀번호로 로그인하세요."}


# ─── 휴대폰 SMS 인증번호 재설정 (2단계) ───────────────────────────────────────
# 무료체험 가입은 이메일이 선택 항목(미입력 시 더미 자동생성)이라 이메일 코드
# 방식이 성립하지 않는 회원이 많다. 대신 가입 시 '필수'로 받은 휴대폰 번호로
# ①인증번호 SMS 발송(아이디+휴대폰 일치 시에만) → ②인증번호 확인 후 재설정.
# 구 단일단계(아이디+휴대폰만으로 즉시 재설정)는 지식증명만으로 계정 탈취가
# 가능해(전화번호는 사실상 공개 정보) 2026-07-11 폐기 — 410 Gone 반환.
_GENERIC_PHONE_FAIL = "입력하신 정보 또는 인증번호가 올바르지 않거나 만료되었습니다."


def _phone_flow_locked(db: Session, user: User, now: datetime) -> bool:
    """휴대폰 재설정 전용 잠금 확인 — 5회 누적 실패 시 15분.

    ★이메일 코드 흐름과 완전히 분리된 전용 카운터(phone_reset_attempts /
    phone_reset_locked_until)★ — 무인증 reset-request 로 카운터가 리셋돼
    쿨다운이 무력화되는 우회를 차단. 쿨다운 경과 시 카운터를 리셋하고 False.
    """
    if (user.phone_reset_attempts or 0) < MAX_RESET_ATTEMPTS:
        return False
    cooldown = user.phone_reset_locked_until
    if cooldown is not None and cooldown.tzinfo is None:
        cooldown = cooldown.replace(tzinfo=timezone.utc)
    if cooldown is not None and now < cooldown:
        return True
    # 쿨다운 경과 → 전용 카운터 리셋 후 계속
    user.phone_reset_attempts = 0
    user.phone_reset_locked_until = None
    db.commit()
    return False


def _registered_phone(db: Session, user: User) -> str:
    """가입 시 휴대폰 번호 조회 — 숫자만 반환 (없으면 빈 문자열).

    1순위: TrialRegistration (홈페이지 가입 — 구조화 저장)
    2순위: CustomerLifecycle.notes (데스크톱 가입 — '연락처:01012345678' 텍스트)
      ※데스크톱 /api/auth/trial-signup 은 과거에 TrialRegistration 을 만들지
        않고 CRM notes 에만 연락처를 남겼다(tak2154 등 기존 회원 전부).
    """
    reg = (
        db.query(TrialRegistration)
        .filter(TrialRegistration.user_id == user.id)
        .first()
    )
    phone_db = _digits(reg.phone) if reg is not None else ""
    if not phone_db:
        try:
            from app.models.crm import CustomerLifecycle
            lc = (
                db.query(CustomerLifecycle)
                .filter(CustomerLifecycle.user_id == user.id)
                .first()
            )
            if lc is not None and lc.notes:
                m = re.search(r"연락처[:\s]*([0-9\-]{9,14})", lc.notes)
                if m:
                    phone_db = _digits(m.group(1))
        except Exception as exc:  # noqa: BLE001
            logger.warning("[password-reset] CRM notes 연락처 조회 실패: %s", exc)
    return phone_db


def _send_reset_sms(phone: str, code: str) -> str:
    """비밀번호 재설정 인증번호 SMS 발송.

    발송 수단(aligo/sens/coolsms/mock/failed)을 반환 — 서버 로그 전용.
    사용자 응답에 수단·성패를 노출하지 않는다 (§178: 성공 위장도, 정보 노출도 금지).
    """
    from app.services.sms_service import send_sms
    return send_sms(
        phone,
        f"[핀큐AI] 비밀번호 재설정 인증번호는 [{code}] 입니다. "
        f"(유효시간 {PHONE_CODE_TTL_MINUTES}분)",
    )


# user enumeration 방지 — 일치 여부와 무관한 동일 응답
_GENERIC_PHONE_REQUEST_MESSAGE = "등록된 정보와 일치하면 인증번호를 발송했습니다"


@router.post("/reset-by-phone/request", summary="휴대폰 재설정 ① SMS 인증번호 요청")
def reset_by_phone_request(
    data: ResetByPhoneRequest, request: Request, db: Session = Depends(get_db)
):
    """아이디(또는 이메일)+휴대폰 일치 시에만 6자리 인증번호를 생성해 SMS 로 발송한다.

    ★`username` 칸이 이메일도 받는다(2026-10-01 · 조각 ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ)★
    홈페이지 무료체험 고객은 **아이디를 고른 적이 없다** — `trial.py:_generate_username`
    이 지어 준다. 그 고객이 돌아올 문은 이 SMS 재설정 **한 개뿐**인데, 그 문이
    본인도 모르는 아이디를 요구했다. `resolve_login_user` 로 로그인과 눈을 맞췄다
    — ★아이디 조회가 먼저이고 값도 종전과 같아서 이미 되던 요청은 안 바뀐다★.
    ★잃는 것이 없다★ 휴대폰 번호 일치·SMS 인증번호·쿨다운·잠금 **전부 그대로**다.

    - ★일치 여부와 무관하게 동일 응답★ — 미가입/불일치/잠금/쿨다운을 응답으로
      구분할 수 없다 (enumeration 방지).
    - 인증번호: bcrypt 해시 저장(평문 금지)·5분 만료·검증시도 5회 제한.
    - 재요청 쿨다운 60초 — SMS 과금 폭탄 방지 (쿨다운 중에도 응답은 동일).
    - 발송 수단(aligo/sens/coolsms/mock)은 서버 로그에만 기록 — 응답 노출 금지.

    ★접속 기록을 남긴다(2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ)★ 이메일 요청과 **같은 사건**이다
    — 아이디+휴대폰을 아는 누군가가 내 비밀번호를 되찾으려 한 것이라, 코드를 못 맞혀
    끝나면 `password_reset` 은 끝까지 안 적힌다. 고객이 물을 자리가 0곳이었다.

    ★인증번호가 실제로 나간 회만 적는다(§178)★ 미가입·휴대폰 불일치·잠금은 `user`
    본인의 요청이라 볼 수 없고(또는 대상이 없고), **쿨다운으로 넘어간 회**는 새 코드를
    한 건도 안 보냈으므로 적지 않는다 — 안 보낸 것을 보냈다고 적으면 거짓이다.
    """
    from fastapi import HTTPException  # 지역 import — 라우트 로컬 사용

    username = (data.username or "").strip()
    phone_in = _digits(data.phone)
    # ★꼴이 어긋난 번호는 ⟪발송했습니다⟫ 로 넘기지 않는다★ (위 `_reset_phone_fault` 머리말)
    #   이 판정은 계정을 ★0번 본다★(DB 조회 전이다) — enumeration 은 종전 그대로다.
    _fault = _reset_phone_fault(username, data.phone)
    if _fault is not None:
        raise HTTPException(status_code=400, detail=_fault)

    user = resolve_login_user(db, username) if username else None
    now = datetime.now(timezone.utc)

    # 자릿수는 ★위 앞문이 이미 셌다★ — 두 벌이 갈라질 자리를 0곳으로 둔다.
    if user is not None and not _phone_flow_locked(db, user, now):
        phone_db = _registered_phone(db, user)
        if phone_db and phone_in == phone_db:
            # 재요청 쿨다운 — 직전 발급 후 60초 이내면 재발급/재발송하지 않는다.
            issued_at = None
            prev_expires = user.phone_verify_expires
            if prev_expires is not None:
                if prev_expires.tzinfo is None:
                    prev_expires = prev_expires.replace(tzinfo=timezone.utc)
                issued_at = prev_expires - timedelta(minutes=PHONE_CODE_TTL_MINUTES)
            if issued_at is not None and now < issued_at + timedelta(seconds=PHONE_RESEND_COOLDOWN_SEC):
                logger.info("[password-reset] SMS 재요청 쿨다운 중 uid=%s (동일 응답)", user.id)
            else:
                code = _new_code()
                user.phone_verify_code_hash = get_password_hash(code)
                user.phone_verify_expires = now + timedelta(minutes=PHONE_CODE_TTL_MINUTES)
                user.phone_verify_attempts = 0
                db.commit()
                method = _send_reset_sms(phone_in, code)
                logger.info(
                    "[password-reset] SMS 인증번호 발급 uid=%s send_method=%s expires=%s",
                    user.id, method, user.phone_verify_expires.isoformat(),
                )
                # 인증번호가 실제로 나간 회만 줄을 세운다(best-effort).
                _log_access(request, "password_reset_request", user_id=user.id)
        else:
            logger.info("[password-reset] SMS 요청 휴대폰 불일치 uid=%s (동일 응답)", user.id)
    else:
        logger.info("[password-reset] SMS 요청 — 미가입/형식오류/잠금 (동일 응답)")

    return {"ok": True, "message": _GENERIC_PHONE_REQUEST_MESSAGE}


@router.post("/reset-by-phone/confirm", summary="휴대폰 재설정 ② 인증번호 확인 + 새 비밀번호")
def reset_by_phone_confirm(data: ResetByPhoneConfirm, request: Request, db: Session = Depends(get_db)):
    """SMS 인증번호 대조 후 새 비밀번호를 설정한다.

    ★`username` 칸이 이메일도 받는다 — ①요청과 같은 눈이어야 한다★ ①에서 이메일로
    인증번호를 받은 고객이 ②에서 못 찾히면 **인증번호를 받고도 못 바꾼다**.

    - 검증: 아이디(또는 이메일)+휴대폰 재대조 + 코드 bcrypt 해시 대조 + 만료(5분)
      + 코드당 검증시도 5회 제한.
    - ★실패·잠금 모두 400 동일오류★ — 미가입/불일치/오답/만료/잠금을
      상태코드·메시지로 구분하지 않는다 (enumeration 방지).
    - 실패는 전용 누적 카운터(phone_reset_attempts)에 합산 — 5회 시 15분 잠금.
    - 성공 시: 비밀번호 갱신 + token_version+1(기존 세션 폐기) + 로그인 잠금
      해제 + 인증번호 필드 초기화.
    """
    from fastapi import HTTPException  # 지역 import — 라우트 로컬 사용

    username = (data.username or "").strip()
    phone_in = _digits(data.phone)
    code_in = (data.code or "").strip()
    new_password = data.new_password or ""

    if len(new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(400, f"비밀번호는 {MIN_PASSWORD_LENGTH}자 이상 입력해주세요.")

    # ★꼴이 어긋난 인증번호도 ⟪기회를 깎지 않고⟫ 되돌린다★ — 이 판정은 계정을 ★0번
    #   본다★(DB 조회 전이므로 미가입·불일치 회에도 같은 400 이 난다 · enumeration 0줄).
    if not _code_looks_issued(code_in):
        raise HTTPException(400, _PHONE_CODE_SHAPE_FAULT)

    # ★꼴이 어긋난 번호·빈 아이디를 ⟪정보가 틀렸다⟫ 로 넘기지 않는다★
    #   ①요청(`reset_by_phone_request`)은 2026-10-16(`ᵈʳᵛ-ʳˢᵗᵖʰˢʰᵖ`)부터 이 앞문을
    #   갖는데 ②확인은 ★그 문이 0개★ 였다 — `010`·빈 아이디가 들어오면 조용히
    #   아래 `if` 를 빗겨 나가 「입력하신 정보 또는 인증번호가 올바르지 않거나
    #   만료되었습니다」 를 냈다. 거짓은 아니지만 ⟪번호를 덜 적었을 뿐⟫ 인 고객이
    #   그 말을 「내 계정은 다른 번호로 돼 있나」 로 읽고 돌아선다 — 그리고 이 문은
    #   무료체험 고객(이메일 선택)에게 ★돌아올 유일한 문★ 이다.
    #   ★잃는 것이 0개다★ 이 가름이 잡는 회는 종전에도 ⟪전부 400 `_GENERIC_PHONE_FAIL`⟫
    #   이었다(번호 9자리 미만 → `if` 빗겨 나감 · 빈 아이디 → `user is None`) ⇒
    #   달라지는 것은 ★문장 하나★ 다. 꼴이 멀쩡한 회의 처리는 한 글자도 안 바뀐다.
    #   ★enumeration 0줄★ 이 판정은 계정을 ★0번 본다★(`resolve_login_user` 앞이다) —
    #   미가입 아이디에도 같은 400 이 난다.
    #   ★남은 기회를 깎지 않는다★ 종전에도 이 회는 카운터를 0번 올렸다(소스로 셌다 ·
    #   증가는 아래 `if` 안에만 있다) — 그 성질을 그대로 지킨다(시험이 센다).
    _fault = _reset_phone_fault(username, data.phone)
    if _fault is not None:
        raise HTTPException(400, _fault)

    user = resolve_login_user(db, username) if username else None
    now = datetime.now(timezone.utc)

    # 자릿수는 ★위 앞문이 이미 셌다★ — 두 라우트가 ⟪같은 이름의 같은 수⟫ 를 쓴다.
    if user is not None and len(phone_in) >= RESET_PHONE_MIN_DIGITS:
        # 잠금 중에도 400 동일오류 — 상태코드로도 계정 존재를 노출하지 않는다.
        if _phone_flow_locked(db, user, now):
            raise HTTPException(400, _GENERIC_PHONE_FAIL)

        # 아이디+휴대폰 재대조 + 발급된 인증번호 검증
        code_ok = False
        phone_db = _registered_phone(db, user)
        if (
            phone_db
            and phone_in == phone_db
            and user.phone_verify_code_hash
            and user.phone_verify_expires is not None
            and (user.phone_verify_attempts or 0) < MAX_RESET_ATTEMPTS
        ):
            expires = user.phone_verify_expires
            if expires.tzinfo is None:
                expires = expires.replace(tzinfo=timezone.utc)
            if now <= expires:
                from app.core.security import verify_password
                code_ok = verify_password(code_in, user.phone_verify_code_hash)

        if code_ok:
            # 통과 → 비밀번호 갱신 + 인증번호/카운터 초기화 + 잠금 해제 + 토큰버전 증가
            user.hashed_password = get_password_hash(new_password)
            user.phone_verify_code_hash = None
            user.phone_verify_expires = None
            user.phone_verify_attempts = 0
            user.phone_reset_attempts = 0
            user.phone_reset_locked_until = None
            user.login_fail_count = 0
            user.locked_until = None
            user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
            db.commit()
            logger.info("[password-reset] SMS 인증 재설정 완료 uid=%s", user.id)
            # 접속 기록에 남긴다 — SMS 코드로 재설정된 회도 고객이 볼 수 있어야 한다.
            _log_access(request, "password_reset", user_id=user.id)
            return {"ok": True, "message": "비밀번호가 재설정되었습니다. 새 비밀번호로 로그인하세요."}

        # 실패 → 코드당 검증시도 + 전용 누적 카운터 증가 (5회째 15분 잠금)
        user.phone_verify_attempts = (user.phone_verify_attempts or 0) + 1
        user.phone_reset_attempts = (user.phone_reset_attempts or 0) + 1
        if user.phone_reset_attempts >= MAX_RESET_ATTEMPTS:
            user.phone_reset_locked_until = now + timedelta(minutes=PHONE_LOCK_MINUTES)
        db.commit()
        logger.info(
            "[password-reset] SMS 인증 실패 uid=%s verify_attempts=%s total_attempts=%s",
            user.id, user.phone_verify_attempts, user.phone_reset_attempts,
        )
    else:
        logger.info("[password-reset] 미등록 아이디 SMS 인증 확인 시도 (동일 오류 반환)")

    # 미가입/불일치/오답/만료/시도초과 — 동일한 일반 오류 (enumeration 방지)
    raise HTTPException(400, _GENERIC_PHONE_FAIL)


@router.post("/reset-by-phone", summary="(구버전) 휴대폰 본인확인 재설정 — 중단")
def reset_by_phone_legacy():
    """구 단일단계 방식(아이디+휴대폰만으로 즉시 재설정) — 보안 강화로 중단.

    엔드포인트는 제거하지 않고 410 Gone 을 반환한다 (구버전 앱 호환 안내).
    새 흐름: /reset-by-phone/request → /reset-by-phone/confirm.
    """
    from fastapi import HTTPException  # 지역 import — 라우트 로컬 사용
    raise HTTPException(410, "인증번호 방식으로 변경되었습니다. 앱을 최신 버전으로 업데이트해주세요.")


# ─── 비밀번호 변경 (로그인 사용자) ─────────────────────────────────────────────
@router.post("/change", summary="비밀번호 변경 (로그인 사용자)")
def change_password(
    data: PasswordChange,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """현재 비밀번호 확인 후 새 비밀번호로 변경한다."""
    from fastapi import HTTPException  # 지역 import — 라우트 로컬 사용
    from app.core.security import verify_password

    new_password = data.new_password or ""
    if len(new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(400, f"새 비밀번호는 {MIN_PASSWORD_LENGTH}자 이상 입력해주세요.")

    # JWT sub 기반 사용자를 세션에 다시 attach (deps 가 다른 세션을 쓸 수 있음)
    user = db.query(User).filter(User.id == current_user.id).first()
    if user is None:
        raise HTTPException(404, "사용자를 찾을 수 없습니다.")

    if not verify_password(data.current_password or "", user.hashed_password):
        raise HTTPException(400, "현재 비밀번호가 일치하지 않습니다.")

    if verify_password(new_password, user.hashed_password):
        raise HTTPException(400, "새 비밀번호가 현재 비밀번호와 같습니다. 다른 비밀번호를 입력해주세요.")

    user.hashed_password = get_password_hash(new_password)
    user.login_fail_count = 0
    user.locked_until = None
    # 토큰버전 증가 → 다른 기기/기존 세션의 토큰은 모두 폐기.
    # 현재 세션은 아래에서 새 tv 로 재발급한 토큰을 클라가 저장해 유지된다.
    user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
    db.commit()

    from app.core.security import create_access_token, create_refresh_token
    tv = user.token_version
    new_access = create_access_token({"sub": str(user.id), "username": user.username, "tv": tv})
    new_refresh = create_refresh_token({"sub": str(user.id), "tv": tv})

    logger.info("[password-change] 비밀번호 변경 완료 uid=%s", user.id)
    # 접속 기록에 남긴다 — 이 화면으로 오는 길이 바로 「내 기록 › 접속」의 손잡이다.
    # ★'password_reset' 과 다른 값을 쓴다★ 재설정(코드·SMS)은 현재 비밀번호를 모르는
    # 사람도 할 수 있고, 변경은 현재 비밀번호를 아는 사람만 한다 — 보안 화면에서
    # 그 둘을 같은 이름으로 적으면 고객이 «내가 한 것인지»를 가를 수 없다(§178).
    _log_access(request, "password_change", user_id=user.id)
    return {
        "ok": True,
        "message": "비밀번호가 변경되었습니다.",
        "access_token": new_access,
        "refresh_token": new_refresh,
    }
