"""
ws_hub.py — WebSocket 허브 라우터 (호환성 레이어)
===================================================
실제 구현은 app/ws/broker_hub.py 에 있음.
이 파일은 app/api/routes/ 구조 일관성을 위한 re-export.

엔드포인트:
  /ws/broker  — 브릿지(Windows PC 키움) 연결
  /ws/ui      — 웹UI 브라우저 연결
"""

# Re-export router from the full implementation
from app.ws.broker_hub import router  # noqa: F401

__all__ = ["router"]
