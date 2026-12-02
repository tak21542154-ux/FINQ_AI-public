"""알림 서비스 — SendGrid 이메일 / FCM 푸시"""
import logging

from sqlalchemy.orm import Session

from app.models.models import TrialRegistration, DeviceToken
from app.services.customer_links import (
    DOWNLOAD_URL,
    RENEW_URL,
    UPGRADE_URL,
    support_line_html,
)
from app.services.user_push import CATEGORY_SYSTEM

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────
# SendGrid 이메일 (준비 상태 — API 키 설정 시 자동 활성화)
# ──────────────────────────────────────────────────────────

def _sendgrid_send(to_email: str, subject: str, html_content: str) -> bool:
    """SendGrid로 이메일 발송. SENDGRID_API_KEY 환경변수 필요."""
    try:
        import os
        from sendgrid import SendGridAPIClient
        from sendgrid.helpers.mail import Mail

        api_key = os.getenv("SENDGRID_API_KEY")
        from_email = os.getenv("SENDGRID_FROM_EMAIL", "noreply@alphasystem.kr")

        if not api_key:
            logger.warning("[SendGrid] SENDGRID_API_KEY not set. Skipping email.")
            return False

        message = Mail(
            from_email=from_email,
            to_emails=to_email,
            subject=subject,
            html_content=html_content,
        )
        client = SendGridAPIClient(api_key)
        response = client.send(message)
        logger.info(f"[SendGrid] Email sent to {to_email}, status={response.status_code}")
        return response.status_code in (200, 202)
    except Exception as e:
        logger.error(f"[SendGrid] Failed to send email: {e}")
        return False


# ──────────────────────────────────────────────────────────
# 이메일 템플릿
# ──────────────────────────────────────────────────────────

# ★체험이냐 «유료 갱신»이냐★ (2026-09-16)
#   만료 안내 발송기(`trial_expiry_scheduler`)는 **활성 라이센스 전수**를 돈다 —
#   체험만이 아니라 유료 고객도 같은 길로 지나간다. 그런데 문구가 「체험 종료
#   N일 전」한 벌뿐이라, 500만원을 낸 골드 고객이 갱신 사흘 전에 「체험이
#   끝납니다」를 받았다. 자기 얘기가 아니라고 여겨 갱신을 놓치게 만드는 문구다.

def _tier_label(license_type) -> str:
    """등급 표시명(🥇 골드 …). ★어느 표에도 없는 값이면 빈 문자열(줄을 뺀다)★

    ── 왜 고쳤나 (2026-10-01 · BACKLOG `ᵈʳᵛ-ʳᵐᵈᵏᵃᵉˡᵃᵇᵉˡ¹` ㈐⑴) ──────────────────
    이 함수는 `LICENSE_TIERS`(여덟 낱말) **만** 보고 있었다. 그런데 `License.type`
    에는 그 밖의 값이 **실제로** 들어온다 — `"paid"` 다
    (`admin_payment.UNGRADED_LICENSE_TYPE` = 등급을 안 적은 월요금 결제 ·
     `admin_members.MIGRATED_LICENSE_TYPE` = 이관 유료회원 **전원**).
    그래서 그 고객에게 나가는 글에서 **등급이 통째로 빠졌다** — 쟀다 ::
      · 만료 예고 메일 제목 「🔔 핀큐AI ⟨빈칸⟩구독 갱신 3일 전 …」
      · 만료 예고 메일 표 — 「이용 등급」 행이 **아예 없다**
      · 만료 예고 알림함 — 「등급: …」 줄이 **아예 없다**
      · 결제 확인 메일 제목 「✅ … 핀큐AI ⟨빈칸⟩구독이 연장되었습니다」·표·푸시·알림함
    ★그 «빠짐» 이 한 화면 안에서 갈라져 보인다★ 만료 예고를 알림함에 적는 길이
    둘이다 — 이 파일(`trial_expiry_scheduler`)과 `license_reminder`(어드민 발송).
    앞 조각(`ef7ec739e`)이 뒤쪽을 화면과 같은 한 벌로 맞춰 「등급: 유료」를 적기
    시작했으므로, 같은 고객의 같은 알림함에 **등급이 있는 줄과 없는 줄**이 나란히
    선다. 그리고 「내 라이선스」 화면은 「유료」라고 말한다.
    ★이것은 «모르는 값» 이 아니다★ 이 저장소는 `"paid"` 를 부르는 이름을 이미 갖고
    있다(`grade_names.GRADE_NAMES["paid"] == "유료"`). 아는 것을 안 적고 있었다.

    ★그래도 «모르면 뺀다» 는 종전 그대로다★ 어느 표에도 없는 값은 여전히 빈
    문자열이고, 부르는 자리들이 그 줄을 **아예 빼고** 나간다 — 고객이 읽는 메일에
    영문 키를 흘리지 않는다(이 함수와 `get_license_label` 의 계약이 거기서 다르다).

    ★이름을 여기서 짓지 않는다★ 이름표를 베끼면 다음 회차에 또 갈라진다 — 화면이
    쓰는 **그 함수**(`instance_manager.get_license_label`)를 그대로 부른다.

    `instance_manager` 는 무거운 모듈이라 **지연 import** 한다 — 이 파일은 발송
    경로에서만 등급을 쓴다(`license_reminder._grade_label` 이 같은 이유로 그렇게 한다).
    """
    key = str(license_type or "").strip().lower()
    if not key:
        return ""
    try:
        from app.services import grade_names
        from app.services.instance_manager import LICENSE_TIERS, get_license_label
    except Exception:
        return ""
    if key not in LICENSE_TIERS and key not in grade_names.GRADE_NAMES:
        # 어느 표에도 없다 — 종전과 같이 빈 문자열이다(부르는 자리가 줄을 뺀다).
        return ""
    return str(get_license_label(key) or "")


def _is_trial_license(license_type) -> bool:
    """체험 등급인가.

    ★비어 있으면 체험으로 본다★ `License.type` 의 기본값이 `"trial"` 이고,
    등급을 못 읽은 회에 유료 고객에게 「갱신」을 말하는 것보다 체험 고객에게
    체험 문구를 주는 쪽이 종전 동작과 같다(회귀 없음).
    """
    return str(license_type or "trial").strip().lower() in ("trial", "free")


def _welcome_template(
    full_name: str, license_key: str, broker: str, trial_end: str, username: str = "",
) -> str:
    """무료체험 환영 메일.

    ★「아이디」 줄이 여기 있어야 하는 이유(2026-10-01 · 조각 ᵈʳᵛ-ᵗʳˡⁱᵈ)★
    홈페이지 무료체험(`/api/v1/trial/register`)은 아이디를 **서버가 지어 준다**
    (`trial.py:_generate_username` — `홍길동12345` 꼴). 그런데 카페24 홈페이지의
    성공 화면은 그 값을 한 글자도 안 그린다(`js/alpha-trial.js:380` 은
    「신청이 완료되었습니다…」 한 줄뿐이다 — 셌다). 그래서 그 고객이 제 아이디를
    ★어디서도 볼 수 없었다★.
      · 로그인은 아이디로만 한다(`auth_service.login_user` 는 `User.username` 만 본다).
      · 「아이디 찾기」 백엔드 라우트는 **0곳**이다(`Step1Login.tsx:194` 가 이미 그렇게
        적어 두었다) — 화면의 손잡이는 서버를 한 번도 안 부른다.
      · 휴대폰 비밀번호 재설정도 **아이디를 요구한다**(`ResetByPhoneRequest.username`).
    즉 세션이 끊기는 순간 그 고객이 제 계정으로 돌아갈 길이 0개였다. 이 메일은
    로그아웃한 고객에게 닿는 **유일한 통로**라 아이디가 여기 있어야 한다.

    ★비밀번호는 적지 않는다★ `trial.py` 가 짓는 임시 비밀번호를 평문으로 흘리지
    않는다(CLAUDE.md 보안 원칙). 아이디를 알면 「비밀번호 찾기」(휴대폰 본인확인)로
    고객이 **직접 정한다** — 그 길을 문장으로 가리킨다.

    ★모르면 줄 자체를 넣지 않는다(§178)★ 아이디를 못 받은 회에 빈칸을 그리면
    «모른다» 가 «없다» 로 읽힌다. 앱(`/api/auth/trial-signup`) 가입은 고객이 아이디를
    손수 적었으므로 값이 와도 해가 없고, 안 와도 메일은 종전 그대로다.
    """
    uid = str(username or "").strip()
    id_row = (
        '<tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">아이디</td>'
        '<td style="padding:10px;font-family:monospace;font-size:16px;color:#1a73e8;">'
        f"{uid}</td></tr>"
    ) if uid else ""
    id_note = (
        '<p style="font-size:14px;color:#333;">로그인은 <b>아이디</b>로 합니다. '
        "비밀번호는 로그인 화면의 「비밀번호 찾기」에서 휴대폰 본인확인으로 직접 정하세요.</p>"
    ) if uid else ""
    return f"""
<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>핀큐AI 무료체험 시작</title></head>
<body style="font-family: sans-serif; background:#f5f5f5; padding:40px;">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:40px;">
    <h1 style="color:#1a73e8;">🎉 핀큐AI 무료체험에 오신 것을 환영합니다!</h1>
    <p style="font-size:16px;color:#333;">안녕하세요, <b>{full_name}</b>님!</p>
    <p>7일 무료체험이 시작되었습니다. 아래 정보를 확인해 주세요.</p>
    <table style="width:100%;border-collapse:collapse;margin:20px 0;">
      {id_row}
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">라이센스 키</td>
          <td style="padding:10px;font-family:monospace;font-size:16px;color:#1a73e8;">{license_key}</td></tr>
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">연동 증권사</td>
          <td style="padding:10px;">{broker}</td></tr>
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">체험 종료일</td>
          <td style="padding:10px;">{trial_end}</td></tr>
    </table>
    {id_note}
    <p>앱을 다운로드하고 라이센스 키를 입력하면 바로 시작할 수 있습니다.</p>
    <a href="{DOWNLOAD_URL}"
       style="display:inline-block;background:#1a73e8;color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:20px;">
      앱 다운로드 →
    </a>
    <hr style="margin:30px 0;border:none;border-top:1px solid #eee;">
    <p style="font-size:12px;color:#999;">{support_line_html()}</p>
  </div>
</body>
</html>
"""


def _expiry_warning_template(
    full_name: str,
    days_left: int,
    license_key: str,
    license_type: str = "trial",
) -> str:
    urgency_color = "#e53935" if days_left == 1 else "#fb8c00"
    trial = _is_trial_license(license_type)
    label = _tier_label(license_type)

    if trial:
        headline = f"⚠️ 체험 기간이 {days_left}일 후 만료됩니다"
        lead = f'''<p>핀큐AI 무료체험이 <b style="color:{urgency_color};">{days_left}일 후</b> 만료됩니다.</p>'''
        cta = "지금 업그레이드 →"
        cta_url = UPGRADE_URL
        title = "핀큐AI 체험 만료 예정"
    else:
        tier_txt = f"<b>{label}</b> " if label else ""
        headline = f"🔔 구독 갱신까지 {days_left}일 남았습니다"
        lead = (
            f'''<p>이용 중이신 {tier_txt}구독이 '''
            f'''<b style="color:{urgency_color};">{days_left}일 후</b> 만료됩니다.</p>'''
        )
        cta = "구독 갱신하기 →"
        cta_url = RENEW_URL
        title = "핀큐AI 구독 갱신 예정"

    # ★이 문장은 지어낸 겁박이 아니다★ 만료되면 `trial_expiry_scheduler` 가
    #   `stop_user_trading` 으로 실행 중인 전략·인스턴스를 실제로 끊고
    #   `user.is_active = False` 로 계정을 잠근다. 고객이 알아야 할 결과다.
    consequence = (
        "<p>만료되면 <b>실행 중인 시스템 트레이딩이 정지되고 계정이 잠깁니다.</b> "
        "기간 안에 연장하시면 설정해 두신 전략이 그대로 이어집니다.</p>"
    )
    rows = f'''<tr><td style="padding:10px;background:#fff3e0;font-weight:bold;">현재 라이센스</td>
          <td style="padding:10px;font-family:monospace;">{license_key}</td></tr>'''
    if label:
        rows += f'''
      <tr><td style="padding:10px;background:#fff3e0;font-weight:bold;">이용 등급</td>
          <td style="padding:10px;">{label}</td></tr>'''

    return f"""
<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>{title}</title></head>
<body style="font-family: sans-serif; background:#f5f5f5; padding:40px;">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:40px;">
    <h1 style="color:{urgency_color};">{headline}</h1>
    <p style="font-size:16px;color:#333;">안녕하세요, <b>{full_name}</b>님!</p>
    {lead}
    {consequence}
    <table style="width:100%;border-collapse:collapse;margin:20px 0;">
      {rows}
    </table>
    <a href="{cta_url}"
       style="display:inline-block;background:{urgency_color};color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:20px;">
      {cta}
    </a>
    <hr style="margin:30px 0;border:none;border-top:1px solid #eee;">
    <p style="font-size:12px;color:#999;">{support_line_html()}</p>
  </div>
</body>
</html>
"""


def _expiry_warning_subject(days_left: int, license_type: str = "trial") -> str:
    """만료 경고 메일 제목. 체험과 유료 갱신은 «고객이 할 일» 이 다르다."""
    if _is_trial_license(license_type):
        return f"⚠️ 핀큐AI 체험 종료 {days_left}일 전 — 지금 업그레이드하세요"
    # 제목에는 등급 이름만 쓴다 — `label` 에 붙은 가격 꼬리표(「🥇 골드 (500만)」)까지
    # 제목에 넣으면 고객이 받은 편지함에서 보는 첫 줄이 가격표가 된다.
    label = _tier_label(license_type).split("(")[0].strip()
    tier_txt = f"{label} " if label else ""
    return f"🔔 핀큐AI {tier_txt}구독 갱신 {days_left}일 전 — 만료되면 매매가 정지됩니다"


def _expired_template(full_name: str, license_type: str = "trial") -> str:
    trial = _is_trial_license(license_type)
    label = _tier_label(license_type)

    if trial:
        title = "핀큐AI 체험 만료"
        headline = "😢 무료체험이 만료되었습니다"
        lead = "<p>7일 무료체험 기간이 종료되었습니다.</p>"
        cta = "정식 구독 시작 →"
        cta_url = UPGRADE_URL
    else:
        title = "핀큐AI 구독 만료"
        headline = "🔔 구독이 만료되었습니다"
        tier_txt = f"<b>{label}</b> " if label else ""
        lead = f"<p>이용하시던 {tier_txt}구독 기간이 종료되었습니다.</p>"
        cta = "구독 갱신하기 →"
        cta_url = RENEW_URL

    return f"""
<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>{title}</title></head>
<body style="font-family: sans-serif; background:#f5f5f5; padding:40px;">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:40px;">
    <h1 style="color:#e53935;">{headline}</h1>
    <p style="font-size:16px;color:#333;">안녕하세요, <b>{full_name}</b>님!</p>
    {lead}
    <p>계정이 잠금 상태로 전환되었고, 실행 중이던 시스템 트레이딩은 정지되었습니다.</p>
    <p>연장하시면 즉시 계정이 복구되고 핀큐AI의 모든 기능을 다시 사용하실 수 있습니다.</p>
    <a href="{cta_url}"
       style="display:inline-block;background:#1a73e8;color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:20px;">
      {cta}
    </a>
    <hr style="margin:30px 0;border:none;border-top:1px solid #eee;">
    <p style="font-size:12px;color:#999;">{support_line_html()}</p>
  </div>
</body>
</html>
"""


def _expired_subject(license_type: str = "trial") -> str:
    if _is_trial_license(license_type):
        return "😢 핀큐AI 무료체험이 만료되었습니다"
    return "🔔 핀큐AI 구독이 만료되었습니다 — 갱신하시면 즉시 복구됩니다"


# ──────────────────────────────────────────────────────────
# FCM 푸시 알림
# ──────────────────────────────────────────────────────────

def _push_category_enabled(user_id: int, category: str, db: Session) -> bool:
    """고객이 그 토글을 껐는지 본다. **판단할 수 없으면 끄지 않은 것으로** 본다.

    `user_push._category_enabled` 와 같은 규칙이되 **이미 열려 있는 세션**으로 읽는다
    (이 파일의 발송은 전부 `db` 를 들고 들어온다 — 세션을 또 열 이유가 없다).
    """
    try:
        from app.api.routes.push import is_category_enabled  # 지연 import — 순환 방지
        return bool(is_category_enabled(user_id, category, db))
    except Exception as exc:  # noqa: BLE001 — 설정을 못 읽는다고 알림을 죽이지 않는다
        logger.warning("[FCM] 푸시 설정 조회 실패(보내는 쪽으로 둔다) user=%s: %s", user_id, exc)
        return True


def _fcm_push(user_id: int, title: str, body: str, db: Session,
              category: str = CATEGORY_SYSTEM) -> int:
    """FCM으로 푸시 알림 발송. firebase_admin 설정 필요.

    ★고객이 끈 알림은 보내지 않는다(BACKLOG ˡᶜⁿ-a³ᵇ)★ 이 파일이 보내는 넷(환영 안내·
    만료 예고·만료·결제 확인)은 전부 알림함 타입이 `SYSTEM` 이다 — 폰 「설정」의
    「시스템 알림」 토글이 그 자리다(`license_reminder.LICENSE_PUSH_CATEGORY` 와
    **같은 뜻의 한 벌**). 여태 이 경로만 토글을 한 번도 안 봐서, 끈 고객에게도
    그대로 나갔다.

    ★§178★ 껐으면 **0** 을 돌린다 — 안 보낸 것을 보냈다고 세지 않는다.
    """
    if not _push_category_enabled(user_id, category, db):
        logger.info("[FCM] user=%s 가 「%s」 알림을 꺼 두어 보내지 않았다.", user_id, category)
        return 0

    sent = 0
    try:
        from firebase_admin import messaging

        tokens = (
            db.query(DeviceToken)
            .filter(DeviceToken.user_id == user_id, DeviceToken.is_active == True)
            .all()
        )
        if not tokens:
            return 0

        for device in tokens:
            try:
                message = messaging.Message(
                    notification=messaging.Notification(title=title, body=body),
                    token=device.token,
                    data={"type": "trial_notification"},
                )
                messaging.send(message)
                sent += 1
            except Exception as e:
                logger.warning(f"[FCM] Token {device.token[:20]}... failed: {e}")
                if "registration-token-not-registered" in str(e):
                    device.is_active = False
                    db.commit()
    except ImportError:
        logger.warning("[FCM] firebase_admin not installed.")
    except Exception as e:
        logger.error(f"[FCM] Push failed: {e}")
    return sent


# ──────────────────────────────────────────────────────────
# 공개 함수
# ──────────────────────────────────────────────────────────

#: 환영 안내가 앱 알림함에서 갖는 타입 → 앱 아이콘 `system`.
#: `PAYMENT_INBOX_TYPE`·`license_reminder.LICENSE_INBOX_TYPE` 과 **같은 값**이다 —
#: 구독 안내이지 매매 «신호» 가 아니다.
WELCOME_INBOX_TYPE = "SYSTEM"

#: 환영 푸시의 제목·본문. 알림함도 **이 글자 그대로** 쓴다(§178 — 한 사건을 두
#: 가지 말로 적지 않는다).
WELCOME_PUSH_TITLE = "핀큐AI 무료체험 시작!"


def _welcome_push_body(license_key: str) -> str:
    return f"7일 무료체험이 시작되었습니다. 라이센스: {license_key}"


def _welcome_inbox_content(
    license_key: str, broker: str, trial_end: str, username: str = "",
) -> str:
    """알림함 본문 — **푸시로 나간 글 그대로** + 메일 표의 칸을 평문 줄로.

    ★문구를 여기서 새로 짓지 않는다(§178)★ 라이센스 키는 푸시 본문에 이미 있고,
    연동 증권사·체험 종료일은 메일 표(`_welcome_template`)에만 있던 칸이라
    앱에서도 같은 값을 볼 수 있게 옮긴다.

    ★모르는 값은 줄 자체를 넣지 않는다(§178)★ 증권사를 못 받은 회에 빈칸을
    적으면 «모른다» 가 «없다» 로 읽힌다.
    """
    lines = [_welcome_push_body(license_key).strip()]
    extra = []
    # ★아이디를 맨 위에 둔다(2026-10-01 · 조각 ᵈʳᵛ-ᵗʳˡⁱᵈ)★ 홈페이지 무료체험은 아이디를
    #  서버가 짓는데(`trial.py:_generate_username`) 카페24 성공 화면이 그 값을 0글자
    #  그린다. 알림함은 **로그인한 동안**에만 보이지만, 그 동안에 적어 둘 수 있는
    #  유일한 자리다 — 세션이 끊기면 로그인도(`login_user` 는 `username` 만 본다)
    #  휴대폰 재설정도(`ResetByPhoneRequest.username`) 아이디 없이는 못 한다.
    if str(username or "").strip():
        extra.append(f"아이디: {str(username).strip()}")
    if str(broker or "").strip():
        extra.append(f"연동 증권사: {str(broker).strip()}")
    if str(trial_end or "").strip():
        extra.append(f"체험 종료일: {str(trial_end).strip()}")
    if extra:
        lines.append("")
        lines.extend(extra)
    return "\n".join(lines)


def send_welcome_notification(
    db: Session,
    user_id: int,
    full_name: str,
    email: str,
    license_key: str,
    broker: str,
    trial_end: str,
    username: str = "",
) -> None:
    """환영 앱 알림함 + 이메일 + 푸시 발송.

    ★`username` 은 «기본값이 있는» 칸이다★ 종전 호출 모양(7개)을 한 줄도 안 바꾼다 —
    안 넘기면 아이디 줄이 없던 그대로다(§178: 모르는 값을 지어내지 않는다).

    ★알림함을 먼저 적는다(2026-09-19 · BACKLOG ᵖᵃʸ-b)★ 종전 통로는 둘뿐이었고
    **가입 직후에는 둘 다 0통이 되는 길**이 있다.
    ⑴ FCM 푸시는 여기서 **구조적으로 0통**이다 — `_fcm_push` 는 `DeviceToken` 이
      없으면 `return 0` 인데, 그 행은 **로그인한** 고객이 `/api/push/register`
      (`api/routes/push.py:83` · `Depends(get_current_user)`)를 불러야 생긴다.
      이 함수는 `/api/trial/register` 가 계정을 만든 **바로 그 요청 안**에서
      불리므로 토큰이 있을 수 없다.
    ⑵ 메일은 `@trial.alpha.local` 로 간다 — 폼에서 이메일을 비운 가입은
      `trial.py:391` 이 `01012345678@trial.alpha.local` 을 만든다(BACKLOG `ᵗʳⁱ-a²`).
      그 주소로 보낸 메일은 아무에게도 닿지 않는다. 스팸함으로 가도 결과는 같다.
    그래서 무료체험을 막 시작한 고객이 「내 라이센스 키가 무엇인가 · 체험이 언제
    끝나는가」 를 앱 안에서 확인할 자리가 **0곳**이었다.

    ★메일이 터져도 행은 이미 적혀 있다★ 그래서 알림함을 **먼저** 적는다
    (결제 확인 `send_payment_confirmed_notification` 과 같은 차례).

    ★발송은 한 통도 안 는다★ 여기서 느는 것은 DB 한 줄이다
    (BACKLOG ˢⁿᵖ-c·ᶜᵖⁿ-c 의 «발송 횟수» 미룸을 넘지 않는다).

    ★`welcome_sent` 의 뜻은 종전 그대로다★ «메일이 나갔는가» 다 — 알림함 성공을
    섞으면 메일이 안 나간 회가 「보냈다」 가 된다.
    """
    _save_inbox(
        user_id,
        WELCOME_PUSH_TITLE,
        _welcome_inbox_content(license_key, broker, trial_end, username),
        WELCOME_INBOX_TYPE,
        log_tag="체험환영",
    )

    html = _welcome_template(full_name, license_key, broker, trial_end, username)
    ok = _sendgrid_send(email, "🎉 핀큐AI 무료체험이 시작되었습니다!", html)

    if ok:
        reg = db.query(TrialRegistration).filter(TrialRegistration.user_id == user_id).first()
        if reg:
            reg.welcome_sent = True
            db.commit()

    _fcm_push(user_id, WELCOME_PUSH_TITLE, _welcome_push_body(license_key), db)


#: 만료 예고가 앱 알림함에서 갖는 타입 → 앱 아이콘 `system`.
#: `WELCOME_INBOX_TYPE`·`PAYMENT_INBOX_TYPE`·`license_reminder.LICENSE_INBOX_TYPE` 과
#: **같은 값**이다 — 구독 안내이지 매매 «신호» 가 아니다.
EXPIRY_INBOX_TYPE = "SYSTEM"


def _license_end_str(license_obj) -> str:
    """이 라이센스의 만료일 — **고객의 달력(KST)**. 모르면 빈 문자열.

    표기는 `license_service.kst_date_str` 하나만 쓴다 — 만료일을 적는 자리가
    여러 곳이라 각자 포맷하면 같은 라이센스가 화면마다 다른 날짜를 말한다.
    """
    end = getattr(license_obj, "end_date", None)
    if end is None:
        return ""
    try:
        from app.services.license_service import kst_date_str

        return kst_date_str(end)
    except Exception:  # noqa: BLE001
        return ""


def _expiry_inbox_content(push_body: str, license_key: str, license_type: str,
                          end_str: str) -> str:
    """알림함 본문 — **푸시로 나간 글 그대로** + 메일에만 있던 칸을 평문 줄로.

    ★문구를 여기서 새로 짓지 않는다(§178)★ 메일·푸시와 다른 말을 하면 고객이 한
    사건을 두 가지로 읽는다.

    ★모르는 값은 줄 자체를 넣지 않는다(§178)★ 등급을 못 읽은 회·만료일을 못 읽은
    회에 빈칸을 적으면 «모른다» 가 «없다» 로 읽힌다.
    """
    lines = [str(push_body or "").strip()]
    extra = []
    if str(license_key or "").strip():
        extra.append(f"라이센스 키: {str(license_key).strip()}")
    label = _tier_label(license_type)
    if label:
        extra.append(f"등급: {label}")
    if end_str:
        extra.append(f"만료일: {end_str}")
    if extra:
        lines.append("")
        lines.extend(extra)
    return "\n".join(lines)


def _save_expiry_inbox(db: Session, user_id: int, days_left, license_obj,
                       title: str, content: str) -> bool:
    """만료 예고 한 줄을 알림함에 적는다 — **이미 적힌 주기면 적지 않는다.**

    ★왜 중복을 세나(2026-09-19 · BACKLOG ᵖᵃʸ-b¹)★ 만료 예고를 적는 길이 둘이다.
    이 파일을 부르는 `trial_expiry_scheduler`(1시간마다 **자동**)와
    `license_reminder`(어드민이 눌러야 돈다)다. 둘은 서로 다른 장부를 보므로
    D-3·D-1·만료일이 겹치면 같은 예고가 알림함에 **두 줄** 선다. 판정·기록은
    `license_reminder` 한 벌로 한다 — 갈리면 한쪽만 새어 나간다.

    ★막는 것은 알림함 한 줄뿐이다★ 메일·푸시는 이 함수와 무관하게 종전 그대로
    나간다(발송 횟수는 한 통도 늘거나 줄지 않는다).
    """
    if license_obj is None:
        # 주기를 모르면 중복을 가릴 수 없다 — 그 회는 적지 않는다. 종전(0줄)과 같다.
        return False
    try:
        from app.services import license_reminder as _lr

        if _lr.inbox_already_written(db, user_id, days_left, license_obj):
            return False
        if not _save_inbox(user_id, title, content,
                           message_type=EXPIRY_INBOX_TYPE, log_tag="만료예고"):
            return False
        _lr.mark_inbox_written(db, user_id, days_left, license_obj)
        return True
    except Exception as exc:  # noqa: BLE001 — 알림함 실패가 메일·푸시를 막지 않는다
        logger.warning("[만료예고] 알림함 저장 실패 (user=%s): %s", user_id, exc)
        return False


def send_expiry_warning(
    db: Session,
    user_id: int,
    full_name: str,
    email: str,
    license_key: str,
    days_left: int,
    license_type: str = "trial",
    license_obj=None,
) -> bool:
    """D-3 / D-1 만료 경고 — 앱 알림함 + 이메일 + 푸시.

    ★반환값을 호출자가 쓴다★ 중복방지 표식(`TrialRegistration.d3_notified`)은
    그 행이 있는 고객에게만 남길 수 있다. 행이 없는 고객도 «보냈다»를 기록할 수
    있도록, 메일이 실제로 나갔는지를 bool 로 돌려준다 —
    `trial_expiry_scheduler` 가 이 값을 보고 라이센스 행에 표식을 남긴다.
    **반환값의 뜻은 종전 그대로 «메일이 나갔는가» 다** — 알림함 성공을 섞으면
    메일이 안 나간 회가 「보냈다」 가 된다.

    ★알림함을 먼저 적는다(2026-09-19 · BACKLOG ᵖᵃʸ-b¹)★ 종전 통로는 메일과 푸시
    둘뿐이었고, 둘 다 0통이 되는 길이 있다 — 메일은 체험 가입이 이메일을 비웠으면
    `@trial.alpha.local` 로 가 아무에게도 닿지 않고(`trial.py:391`), 푸시는
    `DeviceToken` 이 없으면 `_fcm_push` 가 `return 0` 이다. 그러면 돈을 내고 쓰는
    고객이 「내 구독이 며칠 뒤 끊긴다」 를 **앱 어디에서도 못 보고** 끊긴다.

    `license_obj` 를 주면 그 주기에 이미 적힌 줄이 있는지 가린다. 안 주면 종전과
    같이 알림함에 **0줄**이다(주기를 모르면 중복을 셀 수 없다).
    """
    if _is_trial_license(license_type):
        push_title = f"체험 {days_left}일 남았습니다!"
        push_body = "지금 바로 정식 구독을 시작하세요 →"
    else:
        push_title = f"구독 갱신 {days_left}일 전"
        push_body = "만료되면 시스템 트레이딩이 정지됩니다. 지금 갱신하세요 →"

    # ★메일이 터져도 행은 이미 적혀 있다★ 그래서 알림함을 **먼저** 적는다
    #   (환영 `send_welcome_notification`·결제 확인과 같은 차례).
    _save_expiry_inbox(
        db, user_id, days_left, license_obj, push_title,
        _expiry_inbox_content(push_body, license_key, license_type,
                              _license_end_str(license_obj)),
    )

    html = _expiry_warning_template(full_name, days_left, license_key, license_type)
    subject = _expiry_warning_subject(days_left, license_type)
    ok = _sendgrid_send(email, subject, html)

    reg = db.query(TrialRegistration).filter(TrialRegistration.user_id == user_id).first()
    if reg and ok:
        if days_left == 3:
            reg.d3_notified = True
        elif days_left == 1:
            reg.d1_notified = True
        db.commit()

    _fcm_push(user_id, push_title, push_body, db)
    return bool(ok)


def send_expiry_notification(
    db: Session,
    user_id: int,
    full_name: str,
    email: str,
    license_type: str = "trial",
    license_obj=None,
    days_left: int = 0,
) -> bool:
    """만료 알림 — 앱 알림함 + 이메일 + 푸시. **메일이** 나갔으면 True.

    표식은 호출자가 남긴다(종전 그대로). 알림함은 `send_expiry_warning` 과 같은
    이유·같은 한 벌로 적는다(BACKLOG ᵖᵃʸ-b¹) — 계정이 잠긴 고객이 「왜 앱이 안
    열리는가」 를 앱 안에서 볼 수 있어야 한다.
    """
    if _is_trial_license(license_type):
        push_title, push_body = "체험 기간 만료", "정식 구독으로 계속 이용하세요"
    else:
        push_title, push_body = "구독 만료", "갱신하시면 즉시 계정이 복구됩니다"

    _save_expiry_inbox(
        db, user_id, days_left, license_obj, push_title,
        # 만료된 뒤라 라이센스 키는 적지 않는다 — 고객이 할 일은 «연장» 이지
        # 키 입력이 아니고, 잠긴 키를 크게 적으면 아직 쓸 수 있는 것처럼 읽힌다.
        _expiry_inbox_content(push_body, "", license_type,
                              _license_end_str(license_obj)),
    )

    html = _expired_template(full_name, license_type)
    ok = _sendgrid_send(email, _expired_subject(license_type), html)

    reg = db.query(TrialRegistration).filter(TrialRegistration.user_id == user_id).first()
    if reg and ok:
        reg.expired_notified = True
        db.commit()

    _fcm_push(user_id, push_title, push_body, db)
    return bool(ok)


# ──────────────────────────────────────────────────────────
# 결제 확인 — 라이센스 발급/연장 안내 (2026-09-16)
# ──────────────────────────────────────────────────────────
# ★고객이 겪던 일★ 입금이 확인되면 어드민이 「수기 연장」을 누르거나(운영이 지금
#   광고하는 방식) 세틀뱅크 웹훅이 들어와 라이센스가 실제로 늘어난다. 그런데
#   **고객에게는 한 통도 나가지 않았다** — 메일·푸시를 거는 곳이 체험 등록
#   경로(`send_welcome_notification`, 호출부 1곳)뿐이라, 돈을 낸 고객은 라이센스
#   키도 새 만료일도 못 받았다. 앱을 열어 스스로 확인하기 전에는 결제가
#   반영됐는지 알 길이 없었고, 반영이 안 됐을 때도 알 길이 없기는 마찬가지였다.


def _payment_confirmed_subject(license_type: str, is_new: bool) -> str:
    """결제 확인 메일 제목.

    등급 이름만 쓴다 — `label` 의 가격 꼬리표(「🥇 골드 (500만)」)까지 넣으면
    받은 편지함 첫 줄이 가격표가 된다(만료 안내 제목과 같은 규칙).
    """
    label = _tier_label(license_type).split("(")[0].strip()
    tier_txt = f"{label} " if label else ""
    if is_new:
        return f"✅ 결제가 확인되었습니다 — 핀큐AI {tier_txt}이용이 시작되었습니다"
    return f"✅ 결제가 확인되었습니다 — 핀큐AI {tier_txt}구독이 연장되었습니다"


def _payment_confirmed_template(
    full_name: str,
    license_key: str,
    license_type: str,
    end_date: str,
    is_new: bool,
    prev_end_date: str = "",
) -> str:
    label = _tier_label(license_type)
    tier_row = ""
    if label:
        tier_row = (
            '<tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">등급</td>'
            f'<td style="padding:10px;">{label}</td></tr>'
        )

    if is_new:
        headline = "✅ 결제가 확인되었습니다"
        lead = "<p>이용이 시작되었습니다. 아래 정보를 확인해 주세요.</p>"
    else:
        headline = "✅ 결제가 확인되어 구독이 연장되었습니다"
        # ★없는 값을 지어내지 않는다★ 종전 만료일을 모르는 회에는 그 줄을 아예 뺀다.
        if prev_end_date:
            lead = (
                f"<p>이용 종료일이 <b>{prev_end_date}</b> 에서 "
                f"<b>{end_date}</b> 로 연장되었습니다.</p>"
            )
        else:
            lead = "<p>이용 기간이 연장되었습니다. 아래 정보를 확인해 주세요.</p>"

    return f"""
<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>핀큐AI 결제 확인</title></head>
<body style="font-family: sans-serif; background:#f5f5f5; padding:40px;">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:40px;">
    <h1 style="color:#1a73e8;">{headline}</h1>
    <p style="font-size:16px;color:#333;">안녕하세요, <b>{full_name}</b>님!</p>
    {lead}
    <table style="width:100%;border-collapse:collapse;margin:20px 0;">
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">라이센스 키</td>
          <td style="padding:10px;font-family:monospace;font-size:16px;color:#1a73e8;">{license_key}</td></tr>
      {tier_row}
      <tr><td style="padding:10px;background:#f0f4ff;font-weight:bold;">이용 종료일</td>
          <td style="padding:10px;">{end_date}</td></tr>
    </table>
    <p>앱에 라이센스 키를 입력하면 바로 이용할 수 있습니다.</p>
    <a href="{DOWNLOAD_URL}"
       style="display:inline-block;background:#1a73e8;color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:20px;">
      앱 다운로드 →
    </a>
    <hr style="margin:30px 0;border:none;border-top:1px solid #eee;">
    <p style="font-size:12px;color:#999;">
      결제 내용이 실제와 다르면 고객센터로 알려 주세요.<br>
      {support_line_html()}
    </p>
  </div>
</body>
</html>
"""


#: 결제 확인 안내가 앱 알림함에서 갖는 타입 → 앱 아이콘 `system`.
#: ★`ALERT`(=`signal`)를 쓰지 않는다★ 이 글은 매매 «신호» 가 아니라 구독 안내다
#: (`license_reminder.LICENSE_INBOX_TYPE` 과 같은 이유·같은 값). 앱이 아는 다섯
#: (`execution|target|stop_loss|system|signal`) 밖으로 나가면 아이콘이 빈다 —
#: `api/routes/notifications._MESSAGE_TYPE_MAP` 이 그 다섯 안에 넣는 표다.
PAYMENT_INBOX_TYPE = "SYSTEM"


def _payment_confirmed_inbox_content(
    push_body: str,
    license_key: str,
    license_type: str,
    end_date: str,
    prev_end_date: str = "",
) -> str:
    """알림함 본문 — **푸시로 나간 글 그대로** + 메일 표의 칸을 평문 줄로.

    ★문구를 여기서 새로 짓지 않는다(§178)★ 메일·푸시와 다른 말을 하면 고객이 한
    사건을 두 가지로 읽는다. 라이센스 키·등급·종료일은 메일에만 있던 칸이라
    (`_payment_confirmed_template` 의 표) 앱에서도 같은 값을 볼 수 있게 옮긴다.

    ★없는 값은 줄 자체를 넣지 않는다(§178)★ 등급을 모르는 회·종전 만료일을
    모르는 회에 빈칸을 적으면 «모른다» 가 «없다» 로 읽힌다.
    """
    lines = [push_body.strip(), "", f"라이센스 키: {license_key}"]
    label = _tier_label(license_type)
    if label:
        lines.append(f"등급: {label}")
    lines.append(f"이용 종료일: {end_date}")
    if prev_end_date:
        lines.append(f"종전 종료일: {prev_end_date}")
    return "\n".join(lines)


def _save_inbox(
    user_id: int,
    title: str,
    content: str,
    message_type: str = PAYMENT_INBOX_TYPE,
    *,
    log_tag: str = "결제확인",
) -> bool:
    """구독 안내 한 줄을 **그 고객의** 앱 알림함에 남긴다. 실패해도 발송을 막지 않는다.

    ★주인을 모르면 한 줄도 안 적는다(§178)★ 판정은 `app_inbox` 한 벌이다 —
    `user_id` 가 없으면 전체 공지(``NULL``)로 떨어져 **남의 라이센스 키가 모든
    고객에게** 보인다.

    ★한 벌인 이유★ 결제 확인(`ᵖᵃʸ`)과 무료체험 환영(`ᵖᵃʸ-b`)이 같은 규칙을 쓴다 —
    주인 판정·타입·실패 시 «발송은 계속» 이 갈리면 한쪽만 새어 나간다.
    """
    try:
        from app.services.app_inbox import save_user_inbox_message

        return save_user_inbox_message(
            user_id, title, content, message_type=message_type
        )
    except Exception as exc:  # noqa: BLE001 — 알림함 실패가 메일·푸시를 막지 않는다
        logger.warning("[%s] 알림함 저장 실패 (user=%s): %s", log_tag, user_id, exc)
        return False


def send_payment_confirmed_notification(
    db: Session,
    user_id: int,
    full_name: str,
    email: str,
    license_key: str,
    license_type: str,
    end_date: str,
    is_new: bool = False,
    prev_end_date: str = "",
) -> bool:
    """결제 확인(라이센스 발급·연장) 앱 알림함 + 이메일 + 푸시. 메일이 나갔으면 True.

    ★결제 처리를 막지 않는다★ 호출부(`virtual_account`)는 이미 커밋을 끝낸 뒤
    best-effort 로 부른다. 여기서 터져도 라이센스는 이미 늘어나 있다.

    ★이메일이 없으면 메일은 건너뛰고 푸시만 보낸다★ 「보냈다」를 거짓으로
    돌려주지 않는다(§178) — False 를 돌려주고 로그에 사유를 남긴다.

    ★알림함을 먼저 적는다(2026-09-19 · BACKLOG)★ 종전 통로는 둘뿐이었다 —
    SendGrid 메일(이메일이 없는 계정은 0통 · 스팸함으로 가면 0통)과 FCM 푸시
    (앱을 안 깔았거나 토큰이 없으면 0통이고, 받았어도 **다시 볼 수 없다**).
    그래서 돈을 낸 고객이 「입금이 반영됐는가 · 새 만료일이 언제인가 · 내
    라이센스 키가 무엇인가」 를 앱 안에서 확인할 자리가 **0곳**이었다.
    메일·푸시가 터져도 행은 이미 적혀 있게 **먼저** 적는다.

    ★발송은 한 통도 안 는다★ 여기서 느는 것은 DB 한 줄이다
    (BACKLOG ˢⁿᵖ-c·ᶜᵖⁿ-c 의 «발송 횟수» 미룸을 넘지 않는다).

    ★돌려주는 값의 뜻은 종전 그대로다★ «메일이 나갔는가» 다 — 호출부가 그 뜻으로
    쓴다. 알림함 성공을 여기에 섞으면 메일이 안 나간 회가 「나갔다」 가 된다.
    """
    label = _tier_label(license_type).split("(")[0].strip()
    tier_txt = f"{label} " if label else ""
    if is_new:
        push_title = "결제가 확인되었습니다"
        push_body = f"{tier_txt}이용이 시작되었습니다. 종료일 {end_date}"
    else:
        push_title = "구독이 연장되었습니다"
        push_body = f"{tier_txt}이용 종료일이 {end_date} 로 연장되었습니다."
    push_body = push_body.strip()

    _save_inbox(
        user_id,
        push_title,
        _payment_confirmed_inbox_content(
            push_body, license_key, license_type, end_date,
            prev_end_date if not is_new else "",
        ),
    )

    ok = False
    if email:
        html = _payment_confirmed_template(
            full_name or "고객", license_key, license_type, end_date, is_new, prev_end_date
        )
        ok = _sendgrid_send(email, _payment_confirmed_subject(license_type, is_new), html)
    else:
        logger.warning(
            "[결제확인] user_id=%s 에 이메일이 없어 결제 확인 메일을 보내지 못했다.", user_id
        )

    _fcm_push(user_id, push_title, push_body, db)
    return bool(ok)
