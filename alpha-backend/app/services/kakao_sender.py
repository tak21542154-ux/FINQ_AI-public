"""
카카오 채널 1:1 개인톡 자동 발송
Playwright로 카카오 채널 관리자 웹에 로그인 → 대화방에서 메시지 전송
사람이 보내는 것과 100% 동일
"""
import asyncio
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path

logger = logging.getLogger(__name__)

SECRETS_PATH = Path(__file__).parent.parent.parent.parent / ".secrets" / "kakao_channel.json"

try:
    from playwright.async_api import async_playwright
except ImportError:  # pragma: no cover
    async_playwright = None  # type: ignore[assignment]


async def send_kakao_personal_messages(message: str, max_users: int = 50) -> dict:
    """카카오 채널 1:1 대화방 고객에게 개인톡 발송
    
    Args:
        message: 발송할 메시지
        max_users: 최대 발송 인원 (기본 50명)
    
    Returns:
        {"sent": 5, "failed": 0, "users": ["닉네임1", ...]}
    """
    if async_playwright is None:
        logger.error("playwright 미설치: pip install playwright && playwright install chromium")
        return {"sent": 0, "failed": 0, "error": "playwright 미설치"}

    if not SECRETS_PATH.exists():
        return {"sent": 0, "failed": 0, "error": "kakao_channel.json 없음"}

    config = json.loads(SECRETS_PATH.read_text())
    email = config["email"]
    password = config["password"]

    sent = 0
    failed = 0
    sent_users = []

    async with async_playwright() as p:
        try:
            browser = await p.chromium.launch(headless=True)
        except Exception as e:
            logger.error(f"[카카오] 브라우저 실행 오류: {e}")
            return {"sent": 0, "failed": 0, "error": str(e), "users": []}

        context = await browser.new_context(
            viewport={"width": 1280, "height": 800},
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        )
        page = await context.new_page()

        try:
            # 1. 카카오 채널 관리자 로그인
            logger.info("[카카오] 로그인 시도...")
            await page.goto("https://center-pf.kakao.com/login", wait_until="networkidle", timeout=30000)
            
            # 카카오 계정 로그인
            await page.wait_for_selector("input[name='loginId'], input[name='email'], #loginId", timeout=10000)
            
            # 이메일 입력
            email_input = page.locator("input[name='loginId'], input[name='email'], #loginId").first
            await email_input.fill(email)
            
            # 비밀번호 입력
            pw_input = page.locator("input[name='password'], input[type='password'], #password").first
            await pw_input.fill(password)
            
            # 로그인 버튼 클릭
            login_btn = page.locator("button[type='submit'], .btn_login, .submit").first
            await login_btn.click()
            
            await page.wait_for_timeout(3000)
            logger.info("[카카오] 로그인 완료")

            # 2. 1:1 대화방 이동
            await page.goto("https://center-pf.kakao.com/chats", wait_until="networkidle", timeout=30000)
            await page.wait_for_timeout(2000)

            # 3. 대화 목록에서 사용자 찾기
            chat_items = page.locator(".chat-item, .chat_item, [class*='chat'] li, .user-chat")
            count = await chat_items.count()
            logger.info(f"[카카오] 대화방 {count}개 발견")

            for i in range(min(count, max_users)):
                try:
                    # 대화방 클릭
                    item = chat_items.nth(i)
                    user_name = await item.inner_text()
                    user_name = user_name.strip().split("\n")[0][:20]
                    await item.click()
                    await page.wait_for_timeout(1000)

                    # 메시지 입력
                    msg_input = page.locator("textarea, input[type='text'].chat-input, .message-input, [contenteditable='true']").first
                    await msg_input.fill(message)
                    await page.wait_for_timeout(500)

                    # 전송 버튼 클릭 또는 Enter
                    send_btn = page.locator("button.send, .btn_send, button[type='submit']")
                    if await send_btn.count() > 0:
                        await send_btn.first.click()
                    else:
                        await msg_input.press("Enter")

                    await page.wait_for_timeout(2000)  # 2초 간격 (사람처럼)
                    
                    sent += 1
                    sent_users.append(user_name)
                    logger.info(f"[카카오] {user_name}에게 발송 완료 ({sent}/{min(count, max_users)})")

                except Exception as e:
                    failed += 1
                    logger.warning(f"[카카오] 발송 실패: {e}")

            # 대화 목록으로 돌아가기
            await page.goto("https://center-pf.kakao.com/chats", timeout=10000)

        except Exception as e:
            logger.error(f"[카카오] 전체 오류: {e}")
            return {"sent": sent, "failed": failed, "error": str(e), "users": sent_users}
        finally:
            await browser.close()

    return {"sent": sent, "failed": failed, "total": sent + failed, "users": sent_users}


def send_kakao_sync(message: str, max_users: int = 50) -> dict:
    """동기 래퍼"""
    return asyncio.run(send_kakao_personal_messages(message, max_users))


# ─── 카카오 알림톡 (승인 템플릿 기반) ──────────────────────────────────────────
# 정직 규칙(§178, §6): 발신키(알리고 알림톡)는 env 에서만 읽는다. 하드코딩 금지.
#   미설정 시 dry-run(비활성)으로 정직 처리 — 발송성공을 절대 위조하지 않는다.
#   실제 발송은 사전동의·감사 대상. 테스트에서는 dry-run/mock 만 사용.
#
# ENV:
#   KAKAO_ALIMTALK_APIKEY     — 알리고 알림톡 API 키
#   KAKAO_ALIMTALK_USERID     — 알리고 사용자 ID
#   KAKAO_ALIMTALK_SENDERKEY  — 발신프로필키(플러스친구 발신키)
#   KAKAO_ALIMTALK_SENDER     — 발신번호(대체발송 SMS 용, 선택)
#   ALIGO_ALIMTALK_URL        — 엔드포인트(기본: 알리고 알림톡 send)
_ALIMTALK_DEFAULT_URL = "https://kakaoapi.aligo.in/akv10/alimtalk/send/"

# 승인 템플릿 레지스트리 — {템플릿코드: 본문(치환 변수 #{var} 표기)}.
# 실제 승인된 카카오 비즈니스 템플릿 문안과 코드가 일치해야 발송된다.
APPROVED_ALIMTALK_TEMPLATES: dict[str, str] = {
    "ALPHA_TRIAL_WELCOME": (
        "[핀큐AI] #{name}님, 무료체험이 시작되었습니다.\n"
        "시스템트레이딩 대시보드에서 전략을 확인하세요.\n"
        "문의: 고객센터"
    ),
    "ALPHA_TRADE_EXECUTED": (
        "[핀큐AI] #{name}님 체결 안내\n"
        "종목: #{stock}\n"
        "구분: #{side}\n"
        "수량/가격: #{qty}주 / #{price}원\n"
        "본 메시지는 사전동의된 체결 알림입니다."
    ),
    "ALPHA_EMERGENCY_STOP": (
        "[핀큐AI] 긴급정지 완료\n"
        "#{name}님의 실행중 전략 #{count}건이 안전하게 정지되었습니다.\n"
        "사유: #{reason}"
    ),
}


def _utc_now_iso() -> str:
    """tz-aware(UTC) ISO8601 타임스탬프."""
    return datetime.now(timezone.utc).isoformat()


def _render_template(template_code: str, variables: dict | None) -> str | None:
    """승인 템플릿에 변수를 치환해 최종 문안을 만든다. 미승인 코드면 None."""
    body = APPROVED_ALIMTALK_TEMPLATES.get(template_code)
    if body is None:
        return None
    for key, val in (variables or {}).items():
        body = body.replace("#{" + str(key) + "}", str(val))
    return body


def _alimtalk_keys() -> dict:
    """알림톡 발신키를 env 에서 읽는다(호출 시점 로딩)."""
    return {
        "apikey": os.getenv("KAKAO_ALIMTALK_APIKEY", ""),
        "userid": os.getenv("KAKAO_ALIMTALK_USERID", ""),
        "senderkey": os.getenv("KAKAO_ALIMTALK_SENDERKEY", ""),
        "sender": os.getenv("KAKAO_ALIMTALK_SENDER", ""),
    }


def send_kakao_alimtalk(
    template_code: str,
    receiver: str,
    variables: dict | None = None,
    *,
    dry_run: bool | None = None,
) -> dict:
    """승인 템플릿 기반 카카오 알림톡 발송.

    정직 처리:
      - 발신키(env) 미설정 → status="dry_run", sent=False (성공 위조 금지).
      - dry_run=True 명시 → 실제 호출 없이 렌더링 경로만 검증.
      - 미승인 템플릿코드 → status="rejected", sent=False.
      - 실제 API 응답이 성공(code==0)일 때만 sent=True.

    Args:
        template_code: APPROVED_ALIMTALK_TEMPLATES 의 키(승인 템플릿).
        receiver: 수신 전화번호(하이픈 무관).
        variables: 템플릿 치환 변수.
        dry_run: None 이면 키 미설정 시 자동 dry-run. True 강제 dry-run.

    Returns:
        {channel, status, sent, template_code, receiver, rendered, ts, ...}
    """
    ts = _utc_now_iso()
    base = {
        "channel": "kakao_alimtalk",
        "sent": False,
        "template_code": template_code,
        "receiver": receiver,
        "ts": ts,
    }

    rendered = _render_template(template_code, variables)
    if rendered is None:
        logger.error("[알림톡] 미승인 템플릿코드: %s", template_code)
        return {**base, "status": "rejected", "error": "승인되지 않은 템플릿코드"}

    base["rendered"] = rendered
    keys = _alimtalk_keys()
    keys_ready = bool(keys["apikey"] and keys["userid"] and keys["senderkey"] and receiver)

    # 키 미설정 또는 명시적 dry_run → 정직한 비활성 처리
    if dry_run is True or (dry_run is None and not keys_ready):
        reason = "dry_run 강제" if dry_run is True else "발신키 미설정(KAKAO_ALIMTALK_*)"
        logger.warning("[알림톡] 미발송(dry-run) — %s", reason)
        return {**base, "status": "dry_run", "reason": reason}

    # 실제 발송 경로 — 사전동의·감사 대상. 응답 성공만 sent=True 로 정직 처리.
    try:
        import httpx

        url = os.getenv("ALIGO_ALIMTALK_URL", _ALIMTALK_DEFAULT_URL)
        payload = {
            "apikey": keys["apikey"],
            "userid": keys["userid"],
            "senderkey": keys["senderkey"],
            "tpl_code": template_code,
            "sender": keys["sender"],
            "receiver_1": receiver,
            "subject_1": template_code,
            "message_1": rendered,
        }
        resp = httpx.post(url, data=payload, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        ok = str(data.get("code")) == "0"
        if not ok:
            logger.error("[알림톡] 발송 실패 응답: %s", str(data)[:200])
            return {**base, "status": "failed", "response": data}
        return {**base, "status": "sent", "sent": True, "response": data}
    except Exception as exc:  # noqa: BLE001
        logger.error("[알림톡] 발송 예외: %s", exc)
        return {**base, "status": "failed", "error": str(exc)}


if __name__ == "__main__":
    import sys
    msg = sys.argv[1] if len(sys.argv) > 1 else "안녕하세요! 한국AI투자센터입니다."
    result = send_kakao_sync(msg, max_users=3)
    print(json.dumps(result, ensure_ascii=False, indent=2))
