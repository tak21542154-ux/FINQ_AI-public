"""
긴급 에러 텔레그램 알림 시스템
Critical 에러 발생 시 텔레그램 자동 전송
"""
import os
import requests
import json
import traceback
from datetime import datetime

# ★보안감사(2026-11-15)★ 종전에는 봇 토큰·챗 ID 가 **소스에 박혀** 있었다.
#   이 파일은 고객 PC 로 함께 배포되는 브리지 패키지라, 설치파일만 풀어도
#   누구나 토큰을 꺼낼 수 있었다(토큰 = 봇 완전 제어권).
#   → 환경변수에서만 읽는다. 없으면 알림을 보내지 않고 '없다'고 남긴다(§178).
#   유출된 토큰은 @BotFather 에서 **회전**해야 한다 — 코드에서 지우는 것만으로는
#   이미 배포된 설치파일에서 사라지지 않는다.
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "").strip()

def send_error_alert(error_type: str, error_msg: str, context: dict = None):
    """
    긴급 에러 텔레그램 알림
    
    Args:
        error_type: 에러 유형 (예: "OCX_CRASH", "WEBSOCKET_DOWN", "ORDER_FAIL")
        error_msg: 에러 메시지
        context: 추가 컨텍스트 (선택)
    """
    # ★토큰이 없으면 조용히 아무것도 안 한다★ — 종전 코드는 빈 토큰으로
    #   `https://api.telegram.org/bot/sendMessage` 를 때려 404 만 쌓았다.
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        print(f"[ERROR_NOTIFIER] 텔레그램 미설정 — 알림 생략: {error_type}")
        return False
    try:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        
        # 메시지 포매팅
        message = f"""🚨 **알파시스템 브릿지 긴급 알림**

**에러 유형**: {error_type}
**발생 시각**: {timestamp}

**메시지**:
```
{error_msg}
```
"""
        
        if context:
            message += f"\n**추가 정보**:\n```json\n{json.dumps(context, indent=2, ensure_ascii=False)}\n```"
        
        # 텔레그램 전송
        url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
        payload = {
            "chat_id": TELEGRAM_CHAT_ID,
            "text": message,
            "parse_mode": "Markdown"
        }
        
        response = requests.post(url, json=payload, timeout=5)
        return response.status_code == 200
        
    except Exception as e:
        # 알림 실패 시 로컬 로그만 남김 (무한 루프 방지)
        print(f"[ERROR_NOTIFIER] 텔레그램 전송 실패: {e}")
        return False


def wrap_critical_section(func):
    """
    Critical 함수 데코레이터 - 예외 발생 시 자동 알림
    """
    def wrapper(*args, **kwargs):
        try:
            return func(*args, **kwargs)
        except Exception as e:
            error_msg = f"{func.__name__} 실패:\n{traceback.format_exc()}"
            send_error_alert(
                error_type=f"FUNCTION_ERROR: {func.__name__}",
                error_msg=error_msg,
                context={"args": str(args)[:200], "kwargs": str(kwargs)[:200]}
            )
            raise  # 원본 예외 재발생
    return wrapper


# 사용 예시
if __name__ == "__main__":
    # 테스트 알림
    send_error_alert(
        "TEST_ALERT",
        "브릿지 에러 알림 시스템 테스트",
        {"status": "정상 작동"}
    )
