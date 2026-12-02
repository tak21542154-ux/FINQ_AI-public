"""SMS 발송 서비스 — provider 추상화 (2026-07-11).

env 자격증명으로 provider 를 자동 선택한다 (우선순위 순):

    ALIGO_API_KEY + ALIGO_USER_ID + ALIGO_SENDER            → 알리고(Aligo)
    NCP_SENS_SERVICE_ID + NCP_SENS_ACCESS_KEY
      + NCP_SENS_SECRET_KEY + NCP_SENS_SENDER               → 네이버 클라우드 SENS
    COOLSMS_API_KEY + COOLSMS_API_SECRET + COOLSMS_SENDER   → 쿨SMS(coolsms v4)

셋 다 미설정이면 **mock** — 실발송 없이 서버 로그에 메시지를 남기고 "mock" 을
반환한다 (성공 위장 금지, §178: 발송이 일어나지 않았음을 정직하게 기록).

★발송 수단·실패 사유는 서버 로그에만 기록한다 — 사용자 응답에 노출 금지★
(비밀번호 재설정 등 보안 흐름에서 provider/실패 여부가 응답으로 새면
 계정 존재·인프라 정보가 유출된다.)
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
import re
import time
import uuid
from datetime import datetime, timezone

logger = logging.getLogger(__name__)


def _digits(v: str) -> str:
    """수신번호 정규화 — 숫자만 남긴다 (010-1234-5678 → 01012345678)."""
    return re.sub(r"\D", "", v or "")


# ─── provider 설정 감지 ───────────────────────────────────────────────────────
def _aligo_configured() -> bool:
    return all(
        os.getenv(k, "").strip()
        for k in ("ALIGO_API_KEY", "ALIGO_USER_ID", "ALIGO_SENDER")
    )


def _sens_configured() -> bool:
    return all(
        os.getenv(k, "").strip()
        for k in (
            "NCP_SENS_SERVICE_ID", "NCP_SENS_ACCESS_KEY",
            "NCP_SENS_SECRET_KEY", "NCP_SENS_SENDER",
        )
    )


def _coolsms_configured() -> bool:
    return all(
        os.getenv(k, "").strip()
        for k in ("COOLSMS_API_KEY", "COOLSMS_API_SECRET", "COOLSMS_SENDER")
    )


def is_configured() -> bool:
    """실 SMS provider(알리고/SENS/쿨SMS) 중 하나라도 설정됐는지. #3 가입 인증 게이트 판별용."""
    return _aligo_configured() or _sens_configured() or _coolsms_configured()


# ─── provider 별 실발송 ───────────────────────────────────────────────────────
def _send_aligo(phone: str, message: str) -> bool:
    """알리고 SMS 발송 (multi_notification.send_sms_message 와 동일 API)."""
    try:
        import requests
        resp = requests.post(
            "https://apis.aligo.in/send/",
            data={
                "key": os.getenv("ALIGO_API_KEY", "").strip(),
                "user_id": os.getenv("ALIGO_USER_ID", "").strip(),
                "sender": os.getenv("ALIGO_SENDER", "").strip(),
                "receiver": phone,
                "msg": message,
                "msg_type": "SMS",
            },
            timeout=10,
        )
        ok = resp.status_code == 200 and str(resp.json().get("result_code")) == "1"
        if not ok:
            logger.error("[sms] aligo 발송 실패: %s", resp.text[:200])
        return ok
    except Exception as exc:  # noqa: BLE001
        logger.error("[sms] aligo 발송 예외: %s", exc)
        return False


def _send_sens(phone: str, message: str) -> bool:
    """네이버 클라우드 SENS SMS 발송 (v2, HMAC-SHA256 서명)."""
    service_id = os.getenv("NCP_SENS_SERVICE_ID", "").strip()
    access_key = os.getenv("NCP_SENS_ACCESS_KEY", "").strip()
    secret_key = os.getenv("NCP_SENS_SECRET_KEY", "").strip()
    sender = os.getenv("NCP_SENS_SENDER", "").strip()
    try:
        import requests
        timestamp = str(int(time.time() * 1000))
        uri = f"/sms/v2/services/{service_id}/messages"
        to_sign = f"POST {uri}\n{timestamp}\n{access_key}"
        signature = base64.b64encode(
            hmac.new(secret_key.encode(), to_sign.encode(), hashlib.sha256).digest()
        ).decode()
        resp = requests.post(
            f"https://sens.apigw.ntruss.com{uri}",
            json={
                "type": "SMS",
                "from": sender,
                "content": message,
                "messages": [{"to": phone}],
            },
            headers={
                "x-ncp-apigw-timestamp": timestamp,
                "x-ncp-iam-access-key": access_key,
                "x-ncp-apigw-signature-v2": signature,
            },
            timeout=10,
        )
        ok = resp.status_code == 202  # SENS 는 접수 성공 시 202 Accepted
        if not ok:
            logger.error("[sms] sens 발송 실패: %s %s", resp.status_code, resp.text[:200])
        return ok
    except Exception as exc:  # noqa: BLE001
        logger.error("[sms] sens 발송 예외: %s", exc)
        return False


def _send_coolsms(phone: str, message: str) -> bool:
    """쿨SMS(coolsms) v4 단건 발송 (HMAC-SHA256 인증)."""
    api_key = os.getenv("COOLSMS_API_KEY", "").strip()
    api_secret = os.getenv("COOLSMS_API_SECRET", "").strip()
    sender = os.getenv("COOLSMS_SENDER", "").strip()
    try:
        import requests
        date = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        salt = uuid.uuid4().hex
        signature = hmac.new(
            api_secret.encode(), (date + salt).encode(), hashlib.sha256
        ).hexdigest()
        resp = requests.post(
            "https://api.coolsms.co.kr/messages/v4/send",
            json={"message": {"to": phone, "from": sender, "text": message}},
            headers={
                "Authorization": (
                    f"HMAC-SHA256 apiKey={api_key}, date={date}, "
                    f"salt={salt}, signature={signature}"
                ),
            },
            timeout=10,
        )
        ok = resp.status_code == 200
        if not ok:
            logger.error("[sms] coolsms 발송 실패: %s %s", resp.status_code, resp.text[:200])
        return ok
    except Exception as exc:  # noqa: BLE001
        logger.error("[sms] coolsms 발송 예외: %s", exc)
        return False



# ── 로그 위생 ────────────────────────────────────────────────────────────────
#   ★보안★ SMS 본문에는 **인증번호**가 들어간다
#   (auth.py: "[핀큐AI] 인증번호 {code} · 5분 내 입력하세요.",
#    password_reset.py: 비밀번호 재설정 코드).
#   provider 미설정(mock) 경로가 본문을 그대로 로그에 남기고 있었는데, 운영에서
#   SMS 키가 미설정이면 **모든 인증번호가 서버 로그에 평문으로 쌓인다**.
#   로그 열람 권한만 있으면 임의 계정의 인증번호를 읽어 탈취할 수 있었다.
#   → 기본은 내용 미기록. 로컬 개발에서만 ALPHA_LOG_AUTH_CODES=1 로 켠다.
def _mask_phone(digits: str) -> str:
    """수신번호 마스킹 — 앞 3자리·뒤 2자리만 노출."""
    if not digits:
        return ""
    if len(digits) <= 5:
        return digits[:1] + "*" * (len(digits) - 1)
    return f"{digits[:3]}{'*' * (len(digits) - 5)}{digits[-2:]}"


def _log_body_allowed() -> bool:
    """SMS 본문(=인증번호 포함)을 로그에 남겨도 되는가. 기본 False."""
    return os.getenv("ALPHA_LOG_AUTH_CODES", "").strip() in ("1", "true", "TRUE", "yes")


# ─── 공개 API ─────────────────────────────────────────────────────────────────
def send_sms(phone: str, message: str) -> str:
    """SMS 1건 발송 — env 로 provider 자동 선택.

    Returns:
        "aligo" | "sens" | "coolsms"  — 실발송 성공 (해당 provider)
        "mock"                        — provider 미설정: 실발송 없음(로그에만 기록)
        "failed"                      — provider 설정됐으나 발송 실패(서버로그에 오류)

    반환값은 서버 로그 전용이다 — 사용자 응답에 발송 수단/성패를 노출하지 말 것.
    """
    to = _digits(phone)
    if not to:
        logger.error("[sms] 수신번호 없음 — 발송 불가")
        return "failed"

    if _aligo_configured():
        ok = _send_aligo(to, message)
        logger.info("[sms] aligo 발송 %s → %s", "성공" if ok else "실패", _mask_phone(to))
        return "aligo" if ok else "failed"

    if _sens_configured():
        ok = _send_sens(to, message)
        logger.info("[sms] sens 발송 %s → %s", "성공" if ok else "실패", _mask_phone(to))
        return "sens" if ok else "failed"

    if _coolsms_configured():
        ok = _send_coolsms(to, message)
        logger.info("[sms] coolsms 발송 %s → %s", "성공" if ok else "실패", _mask_phone(to))
        return "coolsms" if ok else "failed"

    # Mock — 성공 위장 아님(§178): 실발송이 일어나지 않았음을 명시한다.
    #   ★본문은 남기지 않는다★ — 인증번호가 들어있기 때문(위 _log_body_allowed 참고).
    if _log_body_allowed():
        logger.info("[sms] MOCK (provider 미설정 — 실발송 아님) → %s : %s",
                    _mask_phone(to), message)
    else:
        logger.info(
            "[sms] MOCK (provider 미설정 — 실발송 아님) → %s : 본문 %d자 "
            "(내용 미기록 — 인증번호 유출 방지. 로컬 확인은 ALPHA_LOG_AUTH_CODES=1)",
            _mask_phone(to), len(message or ""),
        )
    return "mock"
